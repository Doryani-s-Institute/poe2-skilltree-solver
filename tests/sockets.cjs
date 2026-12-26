'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');

const CLASS_ID = 10;
const EXPECTED_SOCKETS = Array.from(
  {length: 60},
  (_, i) => `S${String(i + 1).padStart(2, '0')}`
);

async function run() {
  const indexFile = path.resolve(__dirname, '../index.html');
  const rawHtml = fs.readFileSync(indexFile, 'utf8');
  const anchor = 'function solveInBrowser(req) {';
  assert.ok(rawHtml.includes(anchor), 'Missing solveInBrowser anchor in index.html');

  // Expose the solver closure only in the in-memory test page.
  const html = rawHtml.replace(
    anchor,
    `window.routeProbe={state,solveInBrowser};${anchor}`
  );

  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    const page = await browser.newPage({offline: true});
    page.setDefaultTimeout(15000);
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.setContent(html);
    await page.waitForFunction(() => {
      const probe = window.routeProbe;
      if (!probe || !probe.state || typeof probe.solveInBrowser !== 'function') {
        return false;
      }
      const {tree, adj, classById} = probe.state;
      const hasNodes = Boolean(
        tree &&
        tree.nodes &&
        (tree.nodes instanceof Map ? tree.nodes.size > 0 : Object.keys(tree.nodes).length > 0)
      );
      const hasAdj = Boolean(
        adj && (adj instanceof Map ? adj.size > 0 : Object.keys(adj).length > 0)
      );
      const hasClasses = Boolean(
        classById &&
        (classById instanceof Map ? classById.size > 0 : Object.keys(classById).length > 0)
      );
      return hasNodes && hasAdj && hasClasses;
    });

    const report = await page.evaluate(({classId, expectedSockets}) => {
      const {state, solveInBrowser} = window.routeProbe;
      const nodes = state.tree.nodes;
      const cls = state.classById.get(classId);
      const getAllClasses = () => state.classById.values();
      const getNeighbors = id => [...(state.adj.get(id) || [])];
      const hasUnlock = node => Boolean(node.unlock);
      if (!cls || cls.startNode == null) {
        return {setupError: `Missing classId=${classId} or startNode in state.classById`};
      }
      const startId = String(cls.startNode);
      if (!nodes[startId]) {
        return {setupError: `Start node ${startId} for classId=${classId} not found in state.tree.nodes`};
      }

      // Collect all other class start nodes to block during traversal.
      const otherStarts = new Set();
      for (const entry of getAllClasses()) {
        if (entry && entry.startNode != null) {
          const sid = String(entry.startNode);
          if (sid !== startId) otherStarts.add(sid);
        }
      }
      for (const [id, node] of Object.entries(nodes)) {
        if (node && node.kind === 'start' && id !== startId) {
          otherStarts.add(id);
        }
      }

      function isBlocked(nodeId) {
        const node = nodes[nodeId];
        if (!node) return true;
        if (otherStarts.has(nodeId)) return true;
        if (node.refOnly) return true;
        if (node.oracle) return true;
        if (hasUnlock(node)) return true;
        return false;
      }

      // Snapshot adjacency lists before solving to keep verification independent.
      const adjSnapshot = new Map();
      for (const id of Object.keys(nodes)) {
        adjSnapshot.set(id, getNeighbors(id));
      }

      // Independent BFS from classId=10 start node over real adjacency excluding blocked nodes.
      const dist = new Map();
      if (!isBlocked(startId)) {
        dist.set(startId, 0);
        const queue = [startId];
        for (let head = 0; head < queue.length; head++) {
          const curr = queue[head];
          const nextDist = dist.get(curr) + 1;
          for (const next of (adjSnapshot.get(curr) || [])) {
            if (dist.has(next) || isBlocked(next)) continue;
            dist.set(next, nextDist);
            queue.push(next);
          }
        }
      }

      // Enumerate all non-refOnly jewel sockets S01-S60.
      const socketByCode = new Map();
      const duplicateCodes = [];
      for (const [id, node] of Object.entries(nodes)) {
        if (!node || node.kind !== 'jewel' || node.refOnly) continue;
        const code = node.code;
        if (!expectedSockets.includes(code)) throw new Error("Unexpected socket " + id);
        if (socketByCode.has(code)) {
          duplicateCodes.push({code, existingId: socketByCode.get(code), duplicateId: id});
        } else {
          socketByCode.set(code, id);
        }
      }

      const missingSockets = expectedSockets.filter(code => !socketByCode.has(code));
      const checks = [];

      for (const code of expectedSockets) {
        const targetId = socketByCode.get(code);
        if (!targetId) continue;

        const expectedPoints = dist.has(targetId) ? dist.get(targetId) : null;
        const req = {
          classId,
          preferred: [targetId],
          allocated: [],
          weaponSetPreferred: {},
          weaponSetBudget: 3,
          maxWeaponSets: 2,
          mode: 'min_points',
        };

        let result;
        let solveError = null;
        try {
          result = solveInBrowser(req);
        } catch (err) {
          solveError = `${err.name || 'Error'}: ${err.message || String(err)}`;
        }

        if (solveError) {
          checks.push({code, targetId, expectedPoints, solveError});
          continue;
        }

        const allocated = Array.isArray(result && result.allocated)
          ? result.allocated.map(String)
          : null;

        let connected = false;
        let blockedInResult = [];
        if (allocated) {
          blockedInResult = allocated.filter(id => isBlocked(id));
          const allowed = new Set([startId, ...allocated]);
          const visited = new Set([startId]);
          const queue = [startId];
          for (let head = 0; head < queue.length; head++) {
            const curr = queue[head];
            for (const next of (adjSnapshot.get(curr) || [])) {
              if (!allowed.has(next) || visited.has(next)) continue;
              visited.add(next);
              queue.push(next);
            }
          }
          connected = visited.size === allowed.size && visited.has(targetId);
        }

        checks.push({
          code,
          targetId,
          expectedPoints,
          totalPoints: result ? result.totalPoints : null,
          exact: result ? result.exact : null,
          allocated,
          blockedInResult,
          connected,
        });
      }

      return {
        setupError: null,
        startId,
        foundCount: socketByCode.size,
        missingSockets,
        duplicateCodes,
        checks,
      };
    }, {classId: CLASS_ID, expectedSockets: EXPECTED_SOCKETS});

    assert.equal(report.setupError, null, report.setupError || '');
    assert.deepEqual(
      report.duplicateCodes,
      [],
      `Duplicate jewel socket codes: ${JSON.stringify(report.duplicateCodes)}`
    );
    assert.deepEqual(
      report.missingSockets,
      [],
      `Missing non-refOnly jewel sockets: ${report.missingSockets.join(', ')}`
    );
    assert.equal(
      report.checks.length,
      EXPECTED_SOCKETS.length,
      'All 60 jewel sockets S01-S60 must be checked'
    );

    for (const item of report.checks) {
      const label = `${item.code} (node ${item.targetId})`;
      assert.equal(item.solveError || null, null, `${label}: solver threw ${item.solveError}`);
      assert.ok(
        Number.isInteger(item.expectedPoints) && item.expectedPoints >= 1,
        `${label}: unreachable by independent BFS from start node ${report.startId}`
      );
      assert.ok(Array.isArray(item.allocated), `${label}: allocated must be an array`);
      assert.equal(item.exact, true, `${label}: expected exact=true, got ${item.exact}`);
      assert.equal(
        item.totalPoints,
        item.expectedPoints,
        `${label}: totalPoints ${item.totalPoints} !== BFS distance ${item.expectedPoints}`
      );
      assert.equal(
        item.allocated.length,
        item.expectedPoints,
        `${label}: allocated length ${item.allocated.length} !== BFS distance ${item.expectedPoints}`
      );

      const unique = new Set(item.allocated);
      assert.equal(unique.size, item.allocated.length, `${label}: allocated contains duplicate node IDs`);
      assert.equal(
        unique.has(report.startId),
        false,
        `${label}: allocated must not include start node ${report.startId}`
      );
      assert.equal(unique.has(item.targetId), true, `${label}: allocated must include target socket`);
      assert.deepEqual(
        item.blockedInResult,
        [],
        `${label}: allocated includes blocked nodes: ${item.blockedInResult.join(', ')}`
      );
      assert.equal(
        item.connected,
        true,
        `${label}: allocated nodes are not connected to start node ${report.startId}`
      );
    }

    assert.deepEqual(pageErrors, [], `Unexpected page errors: ${pageErrors.join('; ')}`);
    console.log(
      `PASS: verified ${report.checks.length} sockets (S01-S60) from classId=${CLASS_ID} start=${report.startId}`
    );
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
