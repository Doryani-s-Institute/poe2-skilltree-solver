// Manual offline A/B parity & benchmark:
// node tests/manual/squire_parity.cjs old_index.html new_index.html build.xml gear.json
// User-owned fixtures stay outside the repository.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

const STEP_TIMEOUT_MS = 150000;

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sanitizeMessage(err) {
  const firstLine = String(err && err.message ? err.message : err).split(/\r?\n/, 1)[0];
  return firstLine
    .replace(/file:\/\/\/[^\s)'"]+/gi, "<url>")
    .replace(/[A-Za-z]:\\[^\s)'"]+/g, "<path>")
    .slice(0, 240);
}

// Lua table iteration order may change between worker instances. Only
// the ledger and movement sources are unordered. Keep all duplicates.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (!isPlainObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(k => [k,canonical(value[k])]));
}

function normalizeOutput(raw) {
  const out = structuredClone(raw);
  const links = out.actor?.links;
  const compare = (a,b) => {
    const x = JSON.stringify(canonical(a)), y = JSON.stringify(canonical(b));
    return x < y ? -1 : x > y ? 1 : 0;
  };
  if (Array.isArray(links?.ledger)) links.ledger.sort(compare);
  for (const entry of Object.values(links?.movement ?? {})) {
    if (Array.isArray(entry.sources)) entry.sources.sort(compare);
  }
  return out;
}

function assertExactParity(context, expectedRaw, actualRaw) {
  try {
    assert.deepStrictEqual(normalizeOutput(actualRaw), normalizeOutput(expectedRaw));
  } catch {
    throw Error("Full-field parity failed for " + context);
  }
}

function assertValidResult(side, label, out) {
  if (!isPlainObject(out)) throw Error(`[${side}] ${label}: empty or non-object result`);
  if (out.ok !== true) throw Error(`[${side}] ${label}: top-level ok is not true`);
  if (out.error != null) throw Error(`[${side}] ${label}: top-level error present`);
  if (out.links?.error != null) throw Error(`[${side}] ${label}: links.error present`);
  if (!isPlainObject(out.player) || !Number.isFinite(out.player.Str)) {
    throw Error(`[${side}] ${label}: invalid player output`);
  }
  if (!isPlainObject(out.actor)) throw Error(`[${side}] ${label}: missing actor output`);
  if (out.actor.ok !== true) throw Error(`[${side}] ${label}: actor.ok is not true`);
  if (out.actor.error != null) throw Error(`[${side}] ${label}: actor.error present`);
  if (!isPlainObject(out.actor.links)) throw Error(`[${side}] ${label}: missing actor.links`);
  if (out.actor.links.error != null) throw Error(`[${side}] ${label}: actor.links.error present`);
  if (!isPlainObject(out.actor.links.player_after)) {
    throw Error(`[${side}] ${label}: missing actor.links.player_after`);
  }
  if (!isPlainObject(out.actor.links.squire_after)) {
    throw Error(`[${side}] ${label}: missing actor.links.squire_after`);
  }
}

function median(values) {
  if (!values.length) throw Error("No timing samples collected");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function formatMs(ms) {
  return ms.toFixed(1).padStart(8);
}

function formatDelta(oldMs, newMs) {
  const delta = newMs - oldMs;
  return `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}`.padStart(9);
}

function formatSpeedup(oldMs, newMs) {
  return (newMs > 0 ? `${(oldMs / newMs).toFixed(2)}x` : "n/a").padStart(8);
}

function readLocalFile(arg, label) {
  if (!arg || /^https?:\/\//i.test(arg)) {
    throw Error(`Invalid ${label} argument: expected local file path`);
  }
  const resolved = path.resolve(arg);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw Error(`Cannot access ${label} file`);
  }
  if (!stat.isFile()) throw Error(`${label} is not a regular file`);
  return resolved;
}

function readInputs(argv) {
  if (argv.length < 6) {
    throw Error("Usage: node tests/manual/squire_parity.cjs <old_index.html> <new_index.html> <build.xml> <gear.json>");
  }
  const oldHtml = readLocalFile(argv[2], "old_index.html");
  const newHtml = readLocalFile(argv[3], "new_index.html");
  const xmlPath = readLocalFile(argv[4], "build.xml");
  const gearPath = readLocalFile(argv[5], "gear.json");
  const xml = fs.readFileSync(xmlPath, "utf8");
  let gear;
  try {
    gear = JSON.parse(fs.readFileSync(gearPath, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw Error("Failed to parse gear JSON");
  }
  return {
    oldUrl: pathToFileURL(oldHtml).href,
    newUrl: pathToFileURL(newHtml).href,
    xml,
    gear,
  };
}

async function runSequence(browser, htmlUrl, xml, gear, existingPlan) {
  const page = await browser.newPage({ offline: true });
  try {
    await page.goto(htmlUrl);
    return await page.evaluate(
      async ({ xml, gear, existingPlan, timeoutMs }) => {
        if (
          typeof PoB2Core?.squire !== "function" ||
          typeof PoB2Core?.squireSession !== "function" ||
          typeof SquireTree?.specOf !== "function" ||
          typeof SquireTree?.readChoices !== "function"
        ) {
          throw Error("Page missing required PoB2Core/SquireTree entrypoints");
        }

        let plan = existingPlan;
        if (!plan) {
          const doc = new DOMParser().parseFromString(xml, "application/xml");
          const spec = SquireTree.specOf(doc);
          if (!spec) throw Error("Fixture XML has no active passive spec");
          const choices = SquireTree.readChoices(spec);
          const allocated = (spec.getAttribute("nodes") || "")
            .split(",")
            .map((id) => id.trim())
            .filter(Boolean);
          const strIds = [...new Set(allocated)].filter((id) => choices[id] === "str");
          if (strIds.length < 2) {
            throw Error("Fixture needs at least 2 allocated Strength travel nodes");
          }
          const picked = strIds.slice(0, Math.min(3, strIds.length));
          const initial = {
            nodes: Object.fromEntries(picked.map((id) => [id, "0"])),
            choices,
          };
          const [a, b, c] = picked;
          const edits =
            c !== undefined
              ? [
                  { label: "edit-1-dex2", patch: { [a]: "dex", [b]: "dex" } },
                  { label: "edit-2-int2", patch: { [a]: "int", [b]: "int" } },
                  { label: "edit-3-dex1-int1", patch: { [a]: "dex", [b]: "int" } },
                  { label: "edit-4-dex2-int1", patch: { [a]: "dex", [b]: "dex", [c]: "int" } },
                  { label: "edit-5-int2-dex1", patch: { [a]: "int", [b]: "int", [c]: "dex" } },
                ]
              : [
                  { label: "edit-1-dex2", patch: { [a]: "dex", [b]: "dex" } },
                  { label: "edit-2-int2", patch: { [a]: "int", [b]: "int" } },
                  { label: "edit-3-dex1-int1", patch: { [a]: "dex", [b]: "int" } },
                  { label: "edit-4-int1-dex1", patch: { [a]: "int", [b]: "dex" } },
                  { label: "edit-5-dex1", patch: { [a]: "dex" } },
                ];
          const steps = [
            { label: "base", kind: "base", current: initial },
            ...edits.map((e) => ({
              label: e.label,
              kind: "edit",
              current: { nodes: initial.nodes, choices: { ...choices, ...e.patch } },
            })),
            { label: "restore", kind: "restore", current: initial },
          ];
          plan = {
            initial,
            steps,
            strNodeCount: strIds.length,
            mutatedNodeCount: picked.length,
          };
        }

        const session = PoB2Core.squireSession();
        try {
          const runs = [];
          for (const step of plan.steps) {
            const t0 = performance.now();
            const out = await PoB2Core.squire(
              xml,
              gear,
              null,
              AbortSignal.timeout(timeoutMs),
              "as-is",
              {
                initial: structuredClone(plan.initial),
                current: structuredClone(step.current),
                session,
              }
            );
            const elapsedMs = performance.now() - t0;
            runs.push({ label: step.label, kind: step.kind, elapsedMs, out });
          }
          return { plan, runs };
        } finally {
          session.close();
        }
      },
      { xml, gear, existingPlan, timeoutMs: STEP_TIMEOUT_MS }
    );
  } finally {
    await page.close();
  }
}

function validateSideRuns(side, runs) {
  assert.ok(runs.length >= 7, `[${side}] expected at least 7 steps (base + 5 edits + restore)`);
  for (const step of runs) {
    assertValidResult(side, step.label, step.out);
  }
  const base = runs[0];
  const restore = runs[runs.length - 1];
  assert.equal(base.kind, "base", `[${side}] first step must be base`);
  assert.equal(restore.kind, "restore", `[${side}] last step must be restore`);
  for (const step of runs) {
    if (step.kind === "edit") {
      assert.notEqual(
        step.out.player.Str,
        base.out.player.Str,
        `[${side}] ${step.label}: expected player.Str to change from base`
      );
    }
  }
  assertExactParity(`${side} round-trip restore vs base`, base.out, restore.out);
}

(async () => {
  const { oldUrl, newUrl, xml, gear } = readInputs(process.argv);
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  try {
    const oldRes = await runSequence(browser, oldUrl, xml, gear, null);
    validateSideRuns("old", oldRes.runs);

    const newRes = await runSequence(browser, newUrl, xml, gear, oldRes.plan);
    validateSideRuns("new", newRes.runs);

    assert.equal(newRes.runs.length, oldRes.runs.length, "Step count mismatch between old and new");
    for (let i = 0; i < oldRes.runs.length; i++) {
      assertExactParity(`A/B ${oldRes.runs[i].label}`, oldRes.runs[i].out, newRes.runs[i].out);
    }

    const oldEditTimes = oldRes.runs.filter((r) => r.kind === "edit").map((r) => r.elapsedMs);
    const newEditTimes = newRes.runs.filter((r) => r.kind === "edit").map((r) => r.elapsedMs);
    assert.ok(oldEditTimes.length >= 5, "Expected at least 5 uncached edit timings");
    const oldMedian = median(oldEditTimes);
    const newMedian = median(newEditTimes);

    console.log(
      `Squire A/B parity & benchmark (${oldEditTimes.length} uncached edits + base + restore; mutated ${oldRes.plan.mutatedNodeCount}/${oldRes.plan.strNodeCount} str nodes)`
    );
    console.log("step               kind      old_ms    new_ms  delta_ms  speedup");
    for (let i = 0; i < oldRes.runs.length; i++) {
      const o = oldRes.runs[i];
      const n = newRes.runs[i];
      console.log(
        `${o.label.padEnd(18)} ${o.kind.padEnd(7)} ${formatMs(o.elapsedMs)} ${formatMs(n.elapsedMs)} ${formatDelta(o.elapsedMs, n.elapsedMs)} ${formatSpeedup(o.elapsedMs, n.elapsedMs)}`
      );
    }
    console.log(
      `MEDIAN (${oldEditTimes.length} uncached edits): old=${oldMedian.toFixed(1)}ms new=${newMedian.toFixed(1)}ms delta=${(newMedian - oldMedian >= 0 ? "+" : "")}${(newMedian - oldMedian).toFixed(1)}ms speedup=${newMedian > 0 ? (oldMedian / newMedian).toFixed(2) + "x" : "n/a"}`
    );
    console.log(`PASS full-field A/B parity (${oldRes.runs.length} steps) and round-trip restore`);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(sanitizeMessage(err));
  process.exitCode = 1;
});
