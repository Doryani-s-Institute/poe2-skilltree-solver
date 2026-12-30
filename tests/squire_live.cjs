'use strict';

const assert = require('node:assert/strict');
const exported = require('../src/frontend/js/squire_live.js');

const SquireLive = globalThis.SquireLive;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function flushMicrotasks() {
  return Promise.resolve().then(() => Promise.resolve());
}

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createHarness(options) {
  const events = [];
  const waiters = [];

  const notify = (ev) => {
    events.push(ev);
    if (options && typeof options.onNotify === 'function') {
      options.onNotify(ev, instance);
    }
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      if (waiters[i].predicate(ev, events)) {
        const w = waiters.splice(i, 1)[0];
        w.resolve(ev);
      }
    }
  };

  const instance = SquireLive.create({
    delay: options && options.delay !== undefined ? options.delay : 20,
    run: options.run,
    notify,
  });

  function waitFor(predicate, timeoutMs = 1000) {
    for (const ev of events) {
      if (predicate(ev, events)) {
        return Promise.resolve(ev);
      }
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = waiters.indexOf(entry);
        if (idx >= 0) waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for event; seen=${JSON.stringify(events.map((e) => `${e.state}:${e.key}`))}`));
      }, timeoutMs);
      const entry = {
        predicate,
        resolve: (ev) => {
          clearTimeout(timer);
          resolve(ev);
        },
      };
      waiters.push(entry);
    });
  }

  return { instance, events, waitFor };
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('global export and argument validation', () => {
  assert.ok(SquireLive && typeof SquireLive.create === 'function');
  assert.strictEqual(exported, SquireLive);

  assert.throws(() => SquireLive.create(null), TypeError);
  assert.throws(() => SquireLive.create({ run: () => {}, notify: null }), TypeError);
  assert.throws(() => SquireLive.create({ run: null, notify: () => {} }), TypeError);
  assert.throws(() => SquireLive.create({ delay: -1, run: () => {}, notify: () => {} }), RangeError);
  assert.throws(() => SquireLive.create({ delay: Number.NaN, run: () => {}, notify: () => {} }), RangeError);

  const live = SquireLive.create({ run: async () => 1, notify: () => {} });
  assert.throws(() => live.update('', {}), TypeError);
  assert.throws(() => live.update(null, {}), TypeError);
  assert.throws(() => live.update(123, {}), TypeError);
  live.dispose();
});

test('debounced pending -> running -> ready and rapid input coalescing', async () => {
  const calls = [];
  const h = createHarness({
    delay: 25,
    async run(input, signal) {
      calls.push({ input, abortedAtStart: signal.aborted });
      return input.value;
    },
  });

  h.instance.update('k1', { value: 1 });
  h.instance.update('k2', { value: 2 });
  h.instance.update('k3', { value: 0 });

  assert.deepStrictEqual(
    h.events.map((e) => [e.state, e.key]),
    [
      ['pending', 'k1'],
      ['pending', 'k2'],
      ['pending', 'k3'],
    ]
  );
  assert.strictEqual(calls.length, 0);

  const ready = await h.waitFor((e) => e.state === 'ready');
  assert.deepStrictEqual(ready, { state: 'ready', key: 'k3', value: 0, error: undefined });
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(calls[0], { input: { value: 0 }, abortedAtStart: false });
  assert.deepStrictEqual(
    h.events.map((e) => [e.state, e.key]),
    [
      ['pending', 'k1'],
      ['pending', 'k2'],
      ['pending', 'k3'],
      ['running', 'k3'],
      ['ready', 'k3'],
    ]
  );

  h.instance.dispose();
});

test('immediate=true runs without debounce and flushes pending same key once', async () => {
  const calls = [];
  const h = createHarness({
    delay: 200,
    async run(input) {
      calls.push(input);
      return `ok:${input}`;
    },
  });

  h.instance.update('A', 'a', true);
  assert.deepStrictEqual(
    h.events.map((e) => [e.state, e.key]),
    [['running', 'A']]
  );
  assert.strictEqual(calls.length, 1);

  const r1 = await h.waitFor((e) => e.state === 'ready' && e.key === 'A');
  assert.strictEqual(r1.value, 'ok:a');

  // Pending B then immediate flush of B should execute B only once without waiting 200ms
  h.instance.update('B', 'b', false);
  assert.strictEqual(calls.length, 1);
  h.instance.update('B', 'b', true);
  assert.strictEqual(calls.length, 2);

  const r2 = await h.waitFor((e) => e.state === 'ready' && e.key === 'B');
  assert.strictEqual(r2.value, 'ok:b');
  assert.deepStrictEqual(
    h.events.map((e) => [e.state, e.key]),
    [
      ['running', 'A'],
      ['ready', 'A'],
      ['pending', 'B'],
      ['running', 'B'],
      ['ready', 'B'],
    ]
  );

  h.instance.dispose();
});

test('duplicate key is ignored while pending, running, or ready (and no caching after switching)', async () => {
  const deferreds = [];
  const calls = [];
  const h = createHarness({
    delay: 25,
    run(input, signal) {
      const d = createDeferred();
      deferreds.push(d);
      calls.push({ input, signal });
      return d.promise;
    },
  });

  // Duplicate while pending
  h.instance.update('A', 'a1');
  h.instance.update('A', 'a1');
  assert.strictEqual(h.events.length, 1);

  await h.waitFor((e) => e.state === 'running' && e.key === 'A');
  assert.strictEqual(calls.length, 1);

  // Duplicate while running (both immediate=false and immediate=true)
  h.instance.update('A', 'a1');
  h.instance.update('A', 'a1', true);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].signal.aborted, false);
  assert.strictEqual(h.events.length, 2);

  // Resolve A -> ready
  deferreds[0].resolve('resA1');
  await h.waitFor((e) => e.state === 'ready' && e.key === 'A');

  // Duplicate right after ready
  h.instance.update('A', 'a1');
  h.instance.update('A', 'a1', true);
  await sleep(40);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(h.events.length, 3);

  // Switching to B and back to A must re-run A (no caching)
  h.instance.update('B', 'b1', true);
  deferreds[1].resolve('resB1');
  await h.waitFor((e) => e.state === 'ready' && e.key === 'B');

  h.instance.update('A', 'a1', true);
  assert.strictEqual(calls.length, 3);
  deferreds[2].resolve('resA2');
  const readyA2 = await h.waitFor((e) => e.state === 'ready' && e.key === 'A' && e.value === 'resA2');
  assert.strictEqual(readyA2.value, 'resA2');

  h.instance.dispose();
});

test('input change immediately aborts running task and isolates stale result and error', async () => {
  const runs = [];
  const h = createHarness({
    delay: 20,
    run(input, signal) {
      const d = createDeferred();
      runs.push({ input, signal, d });
      return d.promise;
    },
  });

  h.instance.update('A', 'a', true);
  assert.strictEqual(runs.length, 1);
  assert.strictEqual(runs[0].signal.aborted, false);

  // Change to B -> immediately aborts A even during B's debounce wait
  h.instance.update('B', 'b', false);
  assert.strictEqual(runs[0].signal.aborted, true);
  assert.strictEqual(h.events[h.events.length - 1].state, 'pending');
  assert.strictEqual(h.events[h.events.length - 1].key, 'B');

  // Stale A resolves late (ignoring abort) -> must be ignored
  runs[0].d.resolve('stale-A');
  await flushMicrotasks();
  assert.strictEqual(h.events.some((e) => e.value === 'stale-A'), false);

  // B runs, then C supersedes B, then stale B rejects late -> must be ignored
  await h.waitFor((e) => e.state === 'running' && e.key === 'B');
  h.instance.update('C', 'c', true);
  assert.strictEqual(runs[1].signal.aborted, true);

  runs[1].d.reject(new Error('stale-B-error'));
  await flushMicrotasks();
  assert.strictEqual(h.events.some((e) => e.state === 'error'), false);

  runs[2].d.resolve('fresh-C');
  const readyC = await h.waitFor((e) => e.state === 'ready' && e.key === 'C');
  assert.strictEqual(readyC.value, 'fresh-C');

  h.instance.dispose();
});

test('A-B-A race isolates stale A resolution and stale A rejection', async () => {
  const runs = [];
  const h = createHarness({
    delay: 10,
    run(input, signal) {
      const d = createDeferred();
      runs.push({ input, signal, d });
      return d.promise;
    },
  });

  // 1) A starts (run 0)
  h.instance.update('A', 'a-v1', true);
  // 2) B supersedes A (run 1), aborts run 0
  h.instance.update('B', 'b-v1', true);
  assert.strictEqual(runs[0].signal.aborted, true);
  // 3) A supersedes B (run 2), aborts run 1
  h.instance.update('A', 'a-v2', true);
  assert.strictEqual(runs[1].signal.aborted, true);
  assert.strictEqual(runs[2].signal.aborted, false);

  // Stale A (run 0) resolves while fresh A (run 2) is running -> MUST be ignored
  runs[0].d.resolve('stale-A-v1');
  runs[1].d.reject(new Error('stale-B'));
  await flushMicrotasks();
  assert.strictEqual(h.events.some((e) => e.state === 'ready'), false);
  assert.strictEqual(h.events.some((e) => e.state === 'error'), false);

  // Fresh A (run 2) resolves -> delivered
  runs[2].d.resolve('fresh-A-v2');
  const ready = await h.waitFor((e) => e.state === 'ready' && e.key === 'A');
  assert.strictEqual(ready.value, 'fresh-A-v2');

  // Now test stale A rejection in another A-B-A cycle
  h.instance.update('X', 'x1', true); // run 3
  h.instance.update('Y', 'y1', true); // run 4
  h.instance.update('X', 'x2', true); // run 5
  runs[3].d.reject(new Error('stale-X1-err'));
  await flushMicrotasks();
  assert.strictEqual(h.events.some((e) => e.state === 'error'), false);

  runs[5].d.resolve('fresh-X2');
  const readyX = await h.waitFor((e) => e.state === 'ready' && e.key === 'X');
  assert.strictEqual(readyX.value, 'fresh-X2');

  h.instance.dispose();
});

test('async error and synchronous throw allow retrying the same key', async () => {
  let attempt = 0;
  const syncErr = new Error('sync-boom');
  const asyncErr = new Error('async-boom');

  const h = createHarness({
    delay: 15,
    run(input) {
      attempt += 1;
      if (attempt === 1) {
        throw syncErr;
      }
      if (attempt === 2) {
        return Promise.reject(asyncErr);
      }
      return Promise.resolve(`recovered:${input}`);
    },
  });

  // Attempt 1: sync throw must not throw out of update()
  assert.doesNotThrow(() => {
    h.instance.update('A', 'payload', true);
  });
  assert.deepStrictEqual(h.events[h.events.length - 1], {
    state: 'error',
    key: 'A',
    value: undefined,
    error: syncErr,
  });

  // Attempt 2: retry same key A -> async rejection
  h.instance.update('A', 'payload', false);
  const err2 = await h.waitFor((e) => e.state === 'error' && e.error === asyncErr);
  assert.strictEqual(err2.key, 'A');
  assert.strictEqual(err2.value, undefined);

  // Attempt 3: retry same key A -> succeeds
  h.instance.update('A', 'payload', true);
  const ok = await h.waitFor((e) => e.state === 'ready' && e.key === 'A');
  assert.strictEqual(ok.value, 'recovered:payload');
  assert.strictEqual(attempt, 3);

  h.instance.dispose();
});

test('clear cancels pending/running tasks, returns to idle, and deduplicates redundant idle', async () => {
  const runs = [];
  const h = createHarness({
    delay: 30,
    run(input, signal) {
      const d = createDeferred();
      runs.push({ input, signal, d });
      return d.promise;
    },
  });

  // Clear when already idle -> silent
  h.instance.clear();
  assert.strictEqual(h.events.length, 0);

  // Clear while pending -> cancels debounce timer and emits idle
  h.instance.update('A', 'a');
  h.instance.clear();
  await sleep(60);
  assert.strictEqual(runs.length, 0);
  assert.deepStrictEqual(
    h.events.map((e) => [e.state, e.key]),
    [
      ['pending', 'A'],
      ['idle', null],
    ]
  );

  // Clear while running -> aborts signal, emits idle, isolates stale resolve
  h.instance.update('A', 'a', true);
  assert.strictEqual(runs.length, 1);
  h.instance.clear();
  assert.strictEqual(runs[0].signal.aborted, true);
  assert.deepStrictEqual(h.events[h.events.length - 1], {
    state: 'idle',
    key: null,
    value: undefined,
    error: undefined,
  });

  runs[0].d.resolve('stale-after-clear');
  await flushMicrotasks();
  assert.strictEqual(h.events.some((e) => e.state === 'ready'), false);

  // Redundant clear stays silent
  const countBefore = h.events.length;
  h.instance.clear();
  assert.strictEqual(h.events.length, countBefore);

  // Same key A can run again after clear
  h.instance.update('A', 'a', true);
  assert.strictEqual(runs.length, 2);
  runs[1].d.resolve('fresh-after-clear');
  const ready = await h.waitFor((e) => e.state === 'ready');
  assert.strictEqual(ready.value, 'fresh-after-clear');

  h.instance.dispose();
});

test('dispose cancels pending/running tasks and enforces permanent silence', async () => {
  const runs = [];
  const h1 = createHarness({
    delay: 25,
    run(input, signal) {
      const d = createDeferred();
      runs.push({ input, signal, d });
      return d.promise;
    },
  });

  // Dispose during pending
  h1.instance.update('P', 'p');
  const countAfterPending = h1.events.length;
  h1.instance.dispose();
  h1.instance.update('Q', 'q', true);
  h1.instance.clear();
  h1.instance.dispose();
  await sleep(55);
  assert.strictEqual(runs.length, 0);
  assert.strictEqual(h1.events.length, countAfterPending);

  // Dispose during running
  const h2 = createHarness({
    delay: 20,
    run(input, signal) {
      const d = createDeferred();
      runs.push({ input, signal, d });
      return d.promise;
    },
  });

  h2.instance.update('R', 'r', true);
  const countAfterRunning = h2.events.length;
  h2.instance.dispose();
  assert.strictEqual(runs[0].signal.aborted, true);
  assert.strictEqual(h2.events.length, countAfterRunning);

  // Late settle and subsequent calls remain permanently silent
  runs[0].d.reject(new Error('late-after-dispose'));
  h2.instance.update('S', 's', true);
  h2.instance.clear();
  await flushMicrotasks();
  assert.strictEqual(h2.events.length, countAfterRunning);
  assert.strictEqual(runs.length, 1);
});

test('re-entrancy inside notify (pending, running, error retry, ready) and abort listener', async () => {
  // 1) Re-trigger from notify('pending') and notify('running')
  const executed = [];
  const h1 = createHarness({
    delay: 15,
    async run(input) {
      executed.push(input);
      return `done:${input}`;
    },
    onNotify(ev, inst) {
      if (ev.state === 'pending' && ev.key === 'A') {
        inst.update('B', 'b', true);
      } else if (ev.state === 'running' && ev.key === 'B') {
        inst.update('C', 'c', true);
      }
    },
  });

  h1.instance.update('A', 'a', false);
  const readyC = await h1.waitFor((e) => e.state === 'ready' && e.key === 'C');
  await sleep(40);
  assert.strictEqual(readyC.value, 'done:c');
  // Neither A (superseded during pending) nor B (superseded during running notify) should have executed run()
  assert.deepStrictEqual(executed, ['c']);
  h1.instance.dispose();

  // 2) Re-entrant retry on same key inside notify('error') after sync throw, and chain from notify('ready')
  let attempts = 0;
  const h2 = createHarness({
    delay: 10,
    run(input) {
      if (input === 'a') {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('first-sync-fail');
        }
        return Promise.resolve('a-ok');
      }
      return Promise.resolve(`${input}-ok`);
    },
    onNotify(ev, inst) {
      if (ev.state === 'error' && ev.key === 'A' && attempts === 1) {
        inst.update('A', 'a', true);
      } else if (ev.state === 'ready' && ev.key === 'A') {
        // Same-key update during ready must be a no-op; switching to B triggers B
        inst.update('A', 'a', true);
        inst.update('B', 'b', true);
      }
    },
  });

  h2.instance.update('A', 'a', true);
  const readyB = await h2.waitFor((e) => e.state === 'ready' && e.key === 'B');
  assert.strictEqual(readyB.value, 'b-ok');
  assert.strictEqual(attempts, 2);
  assert.deepStrictEqual(
    h2.events.map((e) => [e.state, e.key]),
    [
      ['running', 'A'],
      ['error', 'A'],
      ['running', 'A'],
      ['ready', 'A'],
      ['running', 'B'],
      ['ready', 'B'],
    ]
  );
  h2.instance.dispose();

  // 3) Re-entrant update inside AbortSignal 'abort' listener must win over the outer superseded call
  const runs3 = [];
  let abortedTriggered = false;
  const h3 = createHarness({
    delay: 10,
    run(input, signal) {
      const d = createDeferred();
      runs3.push({ input, signal, d });
      if (input === 'a') {
        signal.addEventListener('abort', () => {
          abortedTriggered = true;
          h3.instance.update('C', 'c', true);
        });
      }
      return d.promise;
    },
  });

  h3.instance.update('A', 'a', true);
  h3.instance.update('B', 'b', true);
  assert.strictEqual(abortedTriggered, true);
  assert.deepStrictEqual(
    runs3.map((r) => r.input),
    ['a', 'c']
  );
  runs3[1].d.resolve('c-wins');
  const ready3 = await h3.waitFor((e) => e.state === 'ready' && e.key === 'C');
  assert.strictEqual(ready3.value, 'c-wins');
  assert.strictEqual(h3.events.some((e) => e.key === 'B'), false);
  h3.instance.dispose();
});

async function main() {
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS ${t.name}`);
    } catch (err) {
      failed += 1;
      console.error(`FAIL ${t.name}`);
      console.error(err);
    }
  }
  if (failed > 0) {
    process.exitCode = 1;
    console.error(`${failed}/${tests.length} test(s) failed`);
  } else {
    console.log(`All ${tests.length} tests passed`);
  }
}

main();
