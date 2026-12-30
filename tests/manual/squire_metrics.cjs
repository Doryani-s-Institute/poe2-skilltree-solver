'use strict';

/**
 * Manual offline Edge verification for v29 squire player metrics (main-skill DPS & EHP),
 * warm-session tree projection/undo, repeated-call isolation (no cross-contamination),
 * UI rendering assertions (#sqPanel, #sqSpirit, #sqDock), and null / 0 / non-finite hygiene.
 *
 * Usage:
 *   node tests/manual/squire_metrics.cjs <index.html> <fixture.xml>
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DEFAULT_TIMEOUT_MS = Number(process.env.SQUIRE_TEST_TIMEOUT_MS) || 120000;

function loadPlaywrightCore() {
  try {
    return require('playwright-core');
  } catch (err) {
    if (err && err.code === 'MODULE_NOT_FOUND') {
      try {
        const resolved = require.resolve('playwright-core', {
          paths: [process.cwd(), __dirname],
        });
        return require(resolved);
      } catch (_) {
        // Fall through to descriptive error.
      }
    }
    throw new Error(
      `Failed to load "playwright-core" (no hardcoded paths are used; install it or set NODE_PATH): ${
        err && err.message ? err.message : String(err)
      }`
    );
  }
}

function parseCliArgs(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log('Usage: node tests/manual/squire_metrics.cjs <index.html> <fixture.xml>');
    process.exit(0);
  }
  if (argv.length < 2) {
    console.error('Usage: node tests/manual/squire_metrics.cjs <index.html> <fixture.xml>');
    process.exit(2);
  }
  const htmlPath = path.resolve(process.cwd(), argv[0]);
  const xmlPath = path.resolve(process.cwd(), argv[1]);
  if (!fs.existsSync(htmlPath) || !fs.statSync(htmlPath).isFile()) {
    throw new Error(`HTML file does not exist: ${htmlPath}`);
  }
  if (!fs.existsSync(xmlPath) || !fs.statSync(xmlPath).isFile()) {
    throw new Error(`XML fixture file does not exist: ${xmlPath}`);
  }
  const fixtureXml = fs.readFileSync(xmlPath, 'utf8');
  if (!fixtureXml.trim()) {
    throw new Error(`XML fixture file is empty: ${xmlPath}`);
  }
  return { htmlPath, xmlPath, fixtureXml };
}

function assertCleanMetric(val, label) {
  if (val === null || val === undefined) {
    return;
  }
  assert.strictEqual(
    typeof val,
    'number',
    `${label}: expected finite number, null, or undefined; got ${typeof val} (${String(val)})`
  );
  assert.ok(Number.isFinite(val), `${label}: expected finite number, got ${String(val)}`);
  assert.ok(!Object.is(val, -0), `${label}: must not be -0`);
}

function assertMetricEqual(actual, expected, label, relTol = 1e-6, absTol = 1e-6) {
  assertCleanMetric(actual, `${label} [actual]`);
  assertCleanMetric(expected, `${label} [expected]`);
  const actualMissing = actual === null || actual === undefined;
  const expectedMissing = expected === null || expected === undefined;
  if (actualMissing || expectedMissing) {
    assert.strictEqual(
      actualMissing,
      expectedMissing,
      `${label}: missingness mismatch (actual=${String(actual)}, expected=${String(expected)})`
    );
    return;
  }
  if (expected === 0) {
    assert.strictEqual(actual, 0, `${label}: expected exact 0, got ${actual}`);
    return;
  }
  const diff = Math.abs(actual - expected);
  const limit = Math.max(absTol, Math.abs(expected) * relTol);
  assert.ok(diff <= limit, `${label}: expected ${expected}, got ${actual} (diff=${diff} > ${limit})`);
}

function deriveAlternateLevelXml(xml) {
  const buildTagRe = /<Build\b[^>]*>/i;
  const tagMatch = xml.match(buildTagRe);
  if (!tagMatch) {
    return null;
  }
  const buildTag = tagMatch[0];
  const levelRe = /\blevel=(["'])(\d+)\1/i;
  const levelMatch = buildTag.match(levelRe);
  let nextTag;
  let origLevel = null;
  let altLevel;
  if (levelMatch) {
    origLevel = Number(levelMatch[2]);
    altLevel = origLevel <= 95 ? origLevel + 5 : origLevel - 5;
    if (altLevel < 1) altLevel = 1;
    if (altLevel === origLevel) altLevel = origLevel === 1 ? 6 : origLevel - 1;
    nextTag = buildTag.replace(levelRe, `level=${levelMatch[1]}${altLevel}${levelMatch[1]}`);
  } else {
    altLevel = 17;
    nextTag = buildTag.replace(/^<Build\b/i, `<Build level="${altLevel}"`);
  }
  return {
    xml: xml.replace(buildTagRe, nextTag),
    origLevel,
    altLevel,
  };
}

function assertCoreSnapshotEqual(actual, expected, label) {
  assert.strictEqual(actual.ok, true, `${label}: expected ok=true`);
  assert.strictEqual(actual.level, expected.level, `${label}: level mismatch`);
  assert.strictEqual(actual.weapon, expected.weapon, `${label}: weapon set mismatch`);
  assert.strictEqual(actual.main, expected.main, `${label}: main socket group mismatch`);
  assertMetricEqual(actual.player?.dps, expected.player?.dps, `${label}.player.dps`);
  assertMetricEqual(actual.player?.ehp, expected.player?.ehp, `${label}.player.ehp`);
  assertMetricEqual(actual.player?.Life, expected.player?.Life, `${label}.player.Life`);
  assertMetricEqual(actual.player?.EnergyShield, expected.player?.EnergyShield, `${label}.player.EnergyShield`);
  assertMetricEqual(actual.player?.Str, expected.player?.Str, `${label}.player.Str`);
  assertMetricEqual(actual.player?.Dex, expected.player?.Dex, `${label}.player.Dex`);
  assertMetricEqual(actual.player?.Int, expected.player?.Int, `${label}.player.Int`);
  assertMetricEqual(actual.spirit?.available, expected.spirit?.available, `${label}.spirit.available`);
  assertMetricEqual(actual.spirit?.reserved, expected.spirit?.reserved, `${label}.spirit.reserved`);
  assertMetricEqual(actual.spirit?.remaining, expected.spirit?.remaining, `${label}.spirit.remaining`);
}

async function waitForModalCalcDone(page, timeoutMs) {
  await page.waitForFunction(
    () => {
      const run = document.getElementById('sqRun');
      const status = document.getElementById('sqStatus');
      const panel = document.getElementById('sqPanel');
      if (!run || !status || !panel) return false;
      if (run.textContent.trim() === '取消计算') return false;
      return Boolean(panel.querySelector('.sq-player')) || status.hasAttribute('data-error');
    },
    null,
    { timeout: timeoutMs }
  );
}

async function readUiState(page) {
  return page.evaluate(() => {
    function readPlayerSection(id) {
      const root = document.getElementById(id);
      if (!root) return null;
      const section = root.querySelector('.sq-player');
      if (!section) return null;
      const metrics = {};
      for (const cell of section.querySelectorAll('.sq-stats > div')) {
        const label = cell.querySelector('small')?.textContent?.trim() || '';
        const value = cell.querySelector('b')?.textContent?.trim() || '';
        metrics[label] = value;
      }
      const noteText = section.querySelector('p')?.textContent?.trim() || '';
      return { metrics, noteText, text: root.textContent || '' };
    }

    function readTopStats(id) {
      const root = document.getElementById(id);
      if (!root) return {};
      const out = {};
      for (const row of root.children) {
        if (!row.classList || !row.classList.contains('sq-stats')) continue;
        for (const cell of row.querySelectorAll(':scope > div')) {
          const label = cell.querySelector('small')?.textContent?.trim() || '';
          const value = cell.querySelector('b')?.textContent?.trim() || '';
          out[label] = value;
        }
      }
      return out;
    }

    const status = document.getElementById('sqStatus');
    const dock = document.getElementById('sqDock');
    return {
      statusText: status?.textContent?.trim() || '',
      statusError: Boolean(status?.hasAttribute('data-error')),
      panel: readPlayerSection('sqPanel'),
      spirit: readPlayerSection('sqSpirit'),
      spiritStats: readTopStats('sqSpirit'),
      dockHidden: Boolean(dock?.hidden),
      dockState: dock?.dataset?.state || '',
      dockSpans: dock ? Array.from(dock.querySelectorAll('span')).map((s) => s.textContent.trim()) : [],
      dockText: dock?.textContent?.trim() || '',
    };
  });
}

async function formatInBrowser(page, value) {
  return page.evaluate((v) => {
    return Number.isFinite(v)
      ? (v === 0 ? 0 : v).toLocaleString('zh-CN', { maximumFractionDigits: 3 })
      : '—';
  }, value);
}

async function main() {
  const { htmlPath, xmlPath, fixtureXml } = parseCliArgs(process.argv.slice(2));
  const { chromium } = loadPlaywrightCore();

  const launchOpts = { headless: true };
  if (process.env.EDGE_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.EDGE_EXECUTABLE_PATH;
  } else {
    launchOpts.channel = process.env.PW_CHANNEL || 'msedge';
  }

  console.log(`[setup] HTML: ${htmlPath}`);
  console.log(`[setup] XML:  ${xmlPath}`);

  const browser = await chromium.launch(launchOpts);
  const blockedRequests = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({ locale: 'zh-CN' });
    await context.route('**/*', (route) => {
      const url = route.request().url();
      if (url.startsWith('file:') || url.startsWith('data:') || url.startsWith('blob:')) {
        return route.continue();
      }
      blockedRequests.push(url);
      return route.abort('blockedbyclient');
    });

    const page = await context.newPage();
    page.on('pageerror', (err) => {
      pageErrors.push(err && err.stack ? err.stack : String(err));
    });

    const fileUrl = pathToFileURL(htmlPath).href;
    await page.goto(fileUrl, { waitUntil: 'domcontentloaded', timeout: DEFAULT_TIMEOUT_MS });
    await page.waitForFunction(
      () =>
        typeof window.PoB2Core?.squire === 'function' &&
        typeof window.PoB2Core?.squireSession === 'function' &&
        typeof window.SquireCache?.create === 'function' &&
        typeof window.Poe2PoBCodec?.decodePoBInBrowser === 'function' &&
        Boolean(document.getElementById('sqDialog')) &&
        Boolean(document.getElementById('btnSquire')),
      null,
      { timeout: DEFAULT_TIMEOUT_MS }
    );

    // -------------------------------------------------------------------------
    // 1. Direct API check: new metrics (player.dps & player.ehp) + hygiene
    // -------------------------------------------------------------------------
    console.log('[1/6] Checking baseline PoB2Core.squire player.dps & player.ehp...');
    const base = await page.evaluate(
      async ({ xml, timeoutMs }) => {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), timeoutMs);
        try {
          return await window.PoB2Core.squire(xml, null, null, ac.signal, 'as-is');
        } finally {
          clearTimeout(timer);
        }
      },
      { xml: fixtureXml, timeoutMs: DEFAULT_TIMEOUT_MS }
    );

    assert.strictEqual(base?.ok, true, 'Baseline PoB2Core.squire call must return ok=true');
    assert.ok(base.player && typeof base.player === 'object', 'Baseline result must contain player object');
    assert.ok(Number.isFinite(base.main) && base.main >= 1, `Expected finite main group >= 1, got ${base.main}`);
    assertCleanMetric(base.player.dps, 'base.player.dps');
    assertCleanMetric(base.player.ehp, 'base.player.ehp');
    assert.ok(
      Number.isFinite(base.player.dps) || Number.isFinite(base.player.ehp),
      `Expected at least one finite new metric (player.dps or player.ehp); got dps=${String(
        base.player.dps
      )}, ehp=${String(base.player.ehp)}`
    );
    console.log(
      `      PASS baseline: level=${base.level}, main=#${base.main}, weapon=${base.weapon}, dps=${String(
        base.player.dps
      )}, ehp=${String(base.player.ehp)}`
    );

    // -------------------------------------------------------------------------
    // 2. Modal UI display check (#sqPanel, #sqSpirit, native vs trial labels)
    // -------------------------------------------------------------------------
    console.log('[2/6] Checking modal UI display (#sqPanel & #sqSpirit)...');
    const expectedDpsText = await formatInBrowser(page, base.player.dps);
    const expectedEhpText = await formatInBrowser(page, base.player.ehp);

    await page.click('#btnSquire');
    await page.waitForSelector('#sqDialog[open]', { timeout: 10000 });
    await page.fill('#sqRaw', fixtureXml);
    await page.click('#sqRun');
    await waitForModalCalcDone(page, DEFAULT_TIMEOUT_MS);

    const uiAfterRun = await readUiState(page);
    assert.strictEqual(
      uiAfterRun.statusError,
      false,
      `Modal calculation failed with status error: ${uiAfterRun.statusText}`
    );
    assert.ok(uiAfterRun.panel, '#sqPanel must render .sq-player section');
    assert.strictEqual(
      uiAfterRun.panel.metrics['玩家主技能 DPS'],
      expectedDpsText,
      `#sqPanel DPS text mismatch: got ${uiAfterRun.panel.metrics['玩家主技能 DPS']}, expected ${expectedDpsText}`
    );
    assert.strictEqual(
      uiAfterRun.panel.metrics['玩家 EHP'],
      expectedEhpText,
      `#sqPanel EHP text mismatch: got ${uiAfterRun.panel.metrics['玩家 EHP']}, expected ${expectedEhpText}`
    );
    assert.ok(
      uiAfterRun.panel.noteText.includes(`#${base.main}`) && uiAfterRun.panel.noteText.includes('试算单列'),
      `#sqPanel note must include main skill group and native/trial separation; got: ${uiAfterRun.panel.noteText}`
    );
    for (const forbidden of ['NaN', 'Infinity', 'undefined']) {
      assert.ok(
        !uiAfterRun.panel.text.includes(forbidden),
        `#sqPanel must not display "${forbidden}"`
      );
    }

    await page.click('#sqDialog [data-sq="spirit"]');
    const uiSpirit = await readUiState(page);
    assert.ok(uiSpirit.spirit, '#sqSpirit must render .sq-player section');
    assert.strictEqual(uiSpirit.spirit.metrics['玩家主技能 DPS'], expectedDpsText, '#sqSpirit DPS mismatch');
    assert.strictEqual(uiSpirit.spirit.metrics['玩家 EHP'], expectedEhpText, '#sqSpirit EHP mismatch');
    for (const key of ['精魂总量', '原生保留', '原生剩余', '试算剩余']) {
      assert.ok(key in uiSpirit.spiritStats, `#sqSpirit must keep native/trial stat "${key}"`);
    }
    console.log(`      PASS modal UI: DPS="${expectedDpsText}", EHP="${expectedEhpText}"`);

    // -------------------------------------------------------------------------
    // 3. Live canvas dock check (when fixture is a full 1_0 character) + capture initial snapshot
    // -------------------------------------------------------------------------
    console.log('[3/6] Checking live canvas dock & capturing tree snapshot...');
    const decodedInfo = await page.evaluate(async (xml) => {
      const pob = await window.Poe2PoBCodec.decodePoBInBrowser(xml);
      return {
        treeVersion: pob.treeVersion,
        fullCharacter: Boolean(pob.fullCharacter),
        classId: Number.isSafeInteger(pob.classId) ? pob.classId : 0,
        ascId: typeof pob.ascId === 'string' ? pob.ascId : (typeof pob.ascendName === 'string' ? pob.ascendName : ''),
        nodes: Array.isArray(pob.nodes) ? pob.nodes.map((n) => String(n)) : [],
      };
    }, fixtureXml);

    let initialSnapshot = null;
    if (decodedInfo.treeVersion === '1_0' && decodedInfo.fullCharacter) {
      await page.click('#sqLink');
      await page.waitForFunction(
        () => {
          const dock = document.getElementById('sqDock');
          const status = document.getElementById('sqStatus');
          if (status?.hasAttribute('data-error')) return true;
          return Boolean(dock && !dock.hidden && (dock.dataset.state === 'ready' || dock.dataset.state === 'error'));
        },
        null,
        { timeout: DEFAULT_TIMEOUT_MS }
      );
      const liveState = await readUiState(page);
      assert.strictEqual(
        liveState.dockState,
        'ready',
        `Live dock did not become ready (state=${liveState.dockState}, status=${liveState.statusText})`
      );
      assert.strictEqual(liveState.dockHidden, false, 'Live dock should be visible while linked');
      const metricsSpan = liveState.dockSpans.find(
        (t) => t.includes('玩家主技能 DPS') && t.includes('EHP')
      );
      assert.ok(
        metricsSpan &&
          metricsSpan.includes(`玩家主技能 DPS ${expectedDpsText}`) &&
          metricsSpan.includes(`EHP ${expectedEhpText}`),
        `Live dock must display DPS and EHP; spans=${JSON.stringify(liveState.dockSpans)}`
      );

      initialSnapshot = await page.evaluate(() => window.squireCanvas?.initial?.() || null);

      // Stop live binding cleanly via UI button.
      const dialogOpen = await page.evaluate(() => Boolean(document.getElementById('sqDialog')?.open));
      if (!dialogOpen) {
        await page.click('#btnSquire');
        await page.waitForSelector('#sqDialog[open]', { timeout: 10000 });
      }
      await page.click('#sqStop');
      const stoppedState = await readUiState(page);
      assert.strictEqual(stoppedState.dockHidden, true, 'Live dock must hide after clicking #sqStop');
      console.log(`      PASS live dock: "${metricsSpan}"`);
    } else {
      console.log(
        `      SKIP live dock link (fixture fullCharacter=${decodedInfo.fullCharacter}, treeVersion=${decodedInfo.treeVersion})`
      );
    }

    if (!initialSnapshot) {
      const nodeMap = {};
      for (const id of decodedInfo.nodes) {
        nodeMap[id] = '0';
      }
      initialSnapshot = {
        classId: decodedInfo.classId,
        ascId: decodedInfo.ascId,
        nodes: nodeMap,
        choices: {},
      };
    }

    // -------------------------------------------------------------------------
    // 4. Warm-session projection & undo verification
    // -------------------------------------------------------------------------
    console.log('[4/6] Checking warm-session tree projection & undo...');
    const nodeKeys = Object.keys(initialSnapshot.nodes || {});
    const projectedSnapshot = JSON.parse(JSON.stringify(initialSnapshot));
    let removedCount = 0;
    if (nodeKeys.length > 0) {
      const dropCount = Math.min(12, Math.max(1, Math.floor(nodeKeys.length / 4)));
      for (const k of nodeKeys.slice(nodeKeys.length - dropCount)) {
        delete projectedSnapshot.nodes[k];
        removedCount += 1;
      }
    }

    const projectionRun = await page.evaluate(
      async ({ xml, initial, projected, timeoutMs }) => {
        const session = window.PoB2Core.squireSession();
        const runOne = async (current) => {
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), timeoutMs);
          try {
            return await window.PoB2Core.squire(xml, null, null, ac.signal, 'as-is', {
              initial,
              current,
              session,
            });
          } finally {
            clearTimeout(timer);
          }
        };
        try {
          const stepInitial = await runOne(initial);
          const stepProjected = await runOne(projected);
          const stepUndone = await runOne(initial);
          return { stepInitial, stepProjected, stepUndone };
        } finally {
          session.close();
        }
      },
      {
        xml: fixtureXml,
        initial: initialSnapshot,
        projected: projectedSnapshot,
        timeoutMs: DEFAULT_TIMEOUT_MS,
      }
    );

    assertCoreSnapshotEqual(projectionRun.stepInitial, base, 'warm-session initial vs baseline');
    assert.strictEqual(projectionRun.stepProjected?.ok, true, 'warm-session projected call must return ok=true');
    assertCleanMetric(projectionRun.stepProjected.player?.dps, 'projected.player.dps');
    assertCleanMetric(projectionRun.stepProjected.player?.ehp, 'projected.player.ehp');
    assertCoreSnapshotEqual(projectionRun.stepUndone, projectionRun.stepInitial, 'warm-session undo vs initial');
    console.log(
      `      PASS projection & undo (removed ${removedCount}/${nodeKeys.length} nodes): ` +
        `projected dps=${String(projectionRun.stepProjected.player?.dps)}, ehp=${String(
          projectionRun.stepProjected.player?.ehp
        )}; undo restored exactly`
    );

    // -------------------------------------------------------------------------
    // 5. Repeated calls & build/variant switching: no cross-contamination
    // -------------------------------------------------------------------------
    console.log('[5/6] Checking repeated calls & build/variant isolation (no cross-contamination)...');
    const altBuild = deriveAlternateLevelXml(fixtureXml);
    const availableVariants = await page.evaluate(() =>
      Array.from(document.getElementById('sqVariant')?.options || []).map((o) => o.value)
    );
    const altVariant = availableVariants.find((v) => v && v !== 'as-is') || null;

    const isolation = await page.evaluate(
      async ({ xmlA, xmlB, variantAlt, initialSnap, timeoutMs }) => {
        const callFresh = async (xml, mode) => {
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), timeoutMs);
          try {
            return await window.PoB2Core.squire(xml, null, null, ac.signal, mode);
          } finally {
            clearTimeout(timer);
          }
        };
        const callSession = async (xml, mode, snap) => {
          const session = window.PoB2Core.squireSession();
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), timeoutMs);
          try {
            return await window.PoB2Core.squire(xml, null, null, ac.signal, mode, {
              initial: snap,
              current: snap,
              session,
            });
          } finally {
            clearTimeout(timer);
            session.close();
          }
        };

        const out = {};
        if (xmlB) {
          out.freshB = await callFresh(xmlB, 'as-is');
          out.freshA2 = await callFresh(xmlA, 'as-is');
          out.sessB = await callSession(xmlB, 'as-is', initialSnap);
          out.sessA = await callSession(xmlA, 'as-is', initialSnap);
        }
        if (variantAlt) {
          out.variantAlt = await callFresh(xmlA, variantAlt);
          out.variantBack = await callFresh(xmlA, 'as-is');
        }
        return out;
      },
      {
        xmlA: fixtureXml,
        xmlB: altBuild ? altBuild.xml : null,
        variantAlt: altVariant,
        initialSnap: initialSnapshot,
        timeoutMs: DEFAULT_TIMEOUT_MS,
      }
    );

    if (altBuild) {
      assert.strictEqual(isolation.freshB?.ok, true, 'Alternate build B fresh call must succeed');
      assert.strictEqual(
        isolation.freshB.level,
        altBuild.altLevel,
        `Build B level must be ${altBuild.altLevel}, got ${isolation.freshB.level}`
      );
      assert.notStrictEqual(isolation.freshB.level, base.level, 'Build B must differ from Build A');
      assertCleanMetric(isolation.freshB.player?.dps, 'freshB.player.dps');
      assertCleanMetric(isolation.freshB.player?.ehp, 'freshB.player.ehp');
      assertCoreSnapshotEqual(isolation.freshA2, base, 'repeat fresh Build A after Build B');

      assert.strictEqual(isolation.sessB?.level, altBuild.altLevel, 'Session Build B level mismatch');
      assertCoreSnapshotEqual(isolation.sessA, base, 'session Build A after session Build B');

      // Also verify modal UI switches B -> A without stale display.
      const expectedBDps = await formatInBrowser(page, isolation.freshB.player?.dps);
      const expectedBEhp = await formatInBrowser(page, isolation.freshB.player?.ehp);

      await page.fill('#sqRaw', altBuild.xml);
      await page.click('#sqRun');
      await waitForModalCalcDone(page, DEFAULT_TIMEOUT_MS);
      const uiB = await readUiState(page);
      assert.strictEqual(uiB.statusError, false, `Modal UI Build B failed: ${uiB.statusText}`);
      assert.ok(uiB.statusText.includes(`等级 ${altBuild.altLevel}`), `Modal UI must show Build B level: ${uiB.statusText}`);
      assert.strictEqual(uiB.panel?.metrics['玩家主技能 DPS'], expectedBDps, 'Modal UI Build B DPS mismatch');
      assert.strictEqual(uiB.panel?.metrics['玩家 EHP'], expectedBEhp, 'Modal UI Build B EHP mismatch');

      await page.fill('#sqRaw', fixtureXml);
      await page.click('#sqRun');
      await waitForModalCalcDone(page, DEFAULT_TIMEOUT_MS);
      const uiABack = await readUiState(page);
      assert.strictEqual(uiABack.statusError, false, `Modal UI Build A restore failed: ${uiABack.statusText}`);
      assert.ok(uiABack.statusText.includes(`等级 ${base.level}`), `Modal UI must restore Build A level: ${uiABack.statusText}`);
      assert.strictEqual(uiABack.panel?.metrics['玩家主技能 DPS'], expectedDpsText, 'Modal UI Build A DPS mismatch');
      assert.strictEqual(uiABack.panel?.metrics['玩家 EHP'], expectedEhpText, 'Modal UI Build A EHP mismatch');
    }

    if (altVariant) {
      assert.strictEqual(isolation.variantAlt?.ok, true, `Variant "${altVariant}" call must succeed`);
      assertCleanMetric(isolation.variantAlt.player?.dps, `variant(${altVariant}).player.dps`);
      assertCleanMetric(isolation.variantAlt.player?.ehp, `variant(${altVariant}).player.ehp`);
      assertCoreSnapshotEqual(isolation.variantBack, base, `repeat as-is after variant(${altVariant})`);
    }
    console.log(
      `      PASS isolation: buildSwitch=${Boolean(altBuild)}, variantSwitch=${altVariant || 'none'}`
    );

    // -------------------------------------------------------------------------
    // 6. Edge-case assertions for null, 0, -0, undefined, NaN, Infinity, -Infinity
    //    (both in real squire_ui.js rendering and in SquireCache)
    // -------------------------------------------------------------------------
    console.log('[6/6] Checking null, 0, -0, undefined, and non-finite handling in UI & SquireCache...');
    const edgeCases = [
      { name: 'zero-both', dps: { kind: 'num', v: 0 }, ehp: { kind: 'num', v: 0 }, expectDps: '0', expectEhp: '0' },
      { name: 'neg-zero', dps: { kind: 'negZero' }, ehp: { kind: 'num', v: 0 }, expectDps: '0', expectEhp: '0' },
      { name: 'null-both', dps: { kind: 'null' }, ehp: { kind: 'null' }, expectDps: '—', expectEhp: '—' },
      { name: 'undef-both', dps: { kind: 'undef' }, ehp: { kind: 'undef' }, expectDps: '—', expectEhp: '—' },
      { name: 'nan-posinf', dps: { kind: 'nan' }, ehp: { kind: 'posInf' }, expectDps: '—', expectEhp: '—' },
      {
        name: 'neginf-finite',
        dps: { kind: 'negInf' },
        ehp: { kind: 'num', v: 12345.6789 },
        expectDps: '—',
        expectEhp: await formatInBrowser(page, 12345.6789),
      },
    ];

    const edgeResults = await page.evaluate(
      async ({ template, cases }) => {
        const makeVal = (spec) => {
          switch (spec.kind) {
            case 'num': return spec.v;
            case 'negZero': return -0;
            case 'null': return null;
            case 'undef': return undefined;
            case 'nan': return Number.NaN;
            case 'posInf': return Number.POSITIVE_INFINITY;
            case 'negInf': return Number.NEGATIVE_INFINITY;
            default: throw new Error(`Unknown spec kind: ${spec.kind}`);
          }
        };

        // Verify SquireCache behavior on 0, -0, null, and non-finite numbers.
        const cache = window.SquireCache.create(4);
        const snapA = { classId: 1, ascId: 'Test', nodes: { '1': '0' }, choices: {} };
        const snapB = { classId: 1, ascId: 'Test', nodes: { '2': '0' }, choices: {} };
        cache.put(snapA, { ok: true, player: { dps: -0, ehp: null } });
        const hitA = cache.get(snapA);
        cache.put(snapB, { ok: true, player: { dps: Number.NaN, ehp: 100 } });
        const missNaN = cache.get(snapB);
        cache.put(snapB, { ok: true, player: { dps: 100, ehp: Number.POSITIVE_INFINITY } });
        const missInf = cache.get(snapB);

        // Verify real UI rendering through #sqRun with controlled metric payloads.
        // Leave the live canvas first: its button restarts the binding.
        // The exported API is frozen. Swap the whole reference inside this
        // isolated test page and restore it even when an assertion fails.
        window.squirePanels.unbind();
        document.getElementById('sqRaw').value = 'mock input';
        const originalCore = window.PoB2Core;
        const out = [];
        try {
          for (const c of cases) {
            const mockResult = JSON.parse(JSON.stringify(template));
            if (c.dps.kind === 'undef') {
              delete mockResult.player.dps;
            } else {
              mockResult.player.dps = makeVal(c.dps);
            }
            if (c.ehp.kind === 'undef') {
              delete mockResult.player.ehp;
            } else {
              mockResult.player.ehp = makeVal(c.ehp);
            }

            let invoked = false;
            window.PoB2Core = { ...originalCore, squire: async () => {
              invoked = true;
              return mockResult;
            }};
            document.getElementById('sqRun').click();
            let done = false;
            const deadline = Date.now() + 5000;
            while (Date.now() < deadline) {
              await new Promise((resolve) => setTimeout(resolve, 5));
              const runBtn = document.getElementById('sqRun');
              const rendered = document.getElementById('sqPanel')?.querySelector('.sq-player');
              if (invoked && runBtn && runBtn.textContent.trim() === '计算面板' && rendered) {
                done = true;
                break;
              }
            }
            if (!done) {
              throw new Error(`Timed out waiting for mock UI render on edge case "${c.name}"`);
            }

            const readMetrics = (id) => {
              const root = document.getElementById(id);
              const section = root?.querySelector('.sq-player');
              const map = {};
              if (section) {
                for (const cell of section.querySelectorAll('.sq-stats > div')) {
                  map[cell.querySelector('small')?.textContent?.trim() || ''] =
                    cell.querySelector('b')?.textContent?.trim() || '';
                }
              }
              return { map, text: section?.textContent || '' };
            };

            out.push({
              name: c.name,
              panel: readMetrics('sqPanel'),
              spirit: readMetrics('sqSpirit'),
            });
          }
        } finally {
          window.PoB2Core = originalCore;
        }

        return {
          cacheCheck: {
            hitADpsIsPosZero: hitA?.player?.dps === 0 && !Object.is(hitA.player.dps, -0),
            hitAEhpIsNull: hitA?.player?.ehp === null,
            missNaNIsUndef: missNaN === undefined,
            missInfIsUndef: missInf === undefined,
          },
          uiCases: out,
        };
      },
      { template: base, cases: edgeCases }
    );

    assert.strictEqual(edgeResults.cacheCheck.hitADpsIsPosZero, true, 'SquireCache must cache 0/-0 as +0');
    assert.strictEqual(edgeResults.cacheCheck.hitAEhpIsNull, true, 'SquireCache must cache null cleanly');
    assert.strictEqual(edgeResults.cacheCheck.missNaNIsUndef, true, 'SquireCache must reject NaN');
    assert.strictEqual(edgeResults.cacheCheck.missInfIsUndef, true, 'SquireCache must reject Infinity');

    for (let i = 0; i < edgeCases.length; i += 1) {
      const spec = edgeCases[i];
      const got = edgeResults.uiCases[i];
      assert.strictEqual(got.panel.map['玩家主技能 DPS'], spec.expectDps, `Edge [${spec.name}] #sqPanel DPS mismatch`);
      assert.strictEqual(got.panel.map['玩家 EHP'], spec.expectEhp, `Edge [${spec.name}] #sqPanel EHP mismatch`);
      assert.strictEqual(got.spirit.map['玩家主技能 DPS'], spec.expectDps, `Edge [${spec.name}] #sqSpirit DPS mismatch`);
      assert.strictEqual(got.spirit.map['玩家 EHP'], spec.expectEhp, `Edge [${spec.name}] #sqSpirit EHP mismatch`);
      for (const bad of ['NaN', 'Infinity', 'undefined', 'null', '-0']) {
        assert.ok(!got.panel.text.includes(bad), `Edge [${spec.name}] #sqPanel leaked "${bad}"`);
        assert.ok(!got.spirit.text.includes(bad), `Edge [${spec.name}] #sqSpirit leaked "${bad}"`);
      }
    }
    console.log('      PASS edge cases (0, -0, null, undefined, NaN, ±Infinity) in UI & SquireCache');

    assert.deepStrictEqual(pageErrors, [], `Uncaught page errors detected: ${pageErrors.join('\n')}`);
    if (blockedRequests.length > 0) {
      console.log(`[info] Offline guard aborted ${blockedRequests.length} external request(s): ${blockedRequests.join(', ')}`);
    }
    console.log('ALL CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('FAIL:', err && err.stack ? err.stack : err);
  process.exit(1);
});
