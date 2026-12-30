'use strict';

const assert = require('node:assert/strict');

require('../src/frontend/js/squire_dps.js');

const EPS = 1e-9;

function assertClose(actual, expected, label) {
  assert.equal(typeof actual, 'number', `${label}: expected number, got ${typeof actual}`);
  assert.ok(Number.isFinite(actual), `${label}: expected finite number, got ${actual}`);
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${label}: expected ${expected} (+/- ${EPS}), got ${actual}`
  );
}

function assertShares(actual, expected, label) {
  assert.ok(Array.isArray(actual), `${label}: shares must be an array`);
  assert.equal(actual.length, expected.length, `${label}: shares length mismatch`);
  for (let i = 0; i < expected.length; i += 1) {
    assertClose(actual[i], expected[i], `${label}: shares[${i}]`);
  }
}

function assertEmptyResult(result, expectedLength, label) {
  assert.ok(result && typeof result === 'object', `${label}: result must be an object`);
  assert.equal(result.dps, null, `${label}: dps must be null`);
  assert.equal(result.rate, null, `${label}: rate must be null`);
  assertShares(result.shares, new Array(expectedLength).fill(0), label);
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }
  return value;
}

let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

test('exposes globalThis.SquireDPS.combine', () => {
  assert.ok(globalThis.SquireDPS && typeof globalThis.SquireDPS === 'object');
  assert.equal(typeof globalThis.SquireDPS.combine, 'function');
});

test('combines different attack speeds with equal action counts by action time (rejects naive sum & unweighted mean)', () => {
  const rows = [
    { dps: 100, rate: 4, ready: true }, // 0.25s/action
    { dps: 500, rate: 1, ready: true }, // 1.00s/action
  ];
  const res = globalThis.SquireDPS.combine(rows, [1, 1]);

  // Time shares: 0.25 / 1.25 = 0.2, 1.00 / 1.25 = 0.8
  // Combined DPS: 0.2 * 100 + 0.8 * 500 = 420
  // Combined rate: (1 + 1) / 1.25 = 1.6
  assertClose(res.dps, 420, 'equal-count different-rate dps');
  assertClose(res.rate, 1.6, 'equal-count different-rate rate');
  assertShares(res.shares, [0.2, 0.8], 'equal-count different-rate');
  assertClose(res.shares[0] + res.shares[1], 1, 'shares sum');

  // Explicitly guard against naive addition or action-count averaging
  assert.ok(Math.abs(res.dps - 600) > 1, 'must not naively add DPS');
  assert.ok(Math.abs(res.dps - 300) > 1, 'must not average DPS by action count');
  assert.ok(Math.abs(res.rate - 5) > 0.1, 'must not naively add rates');
  assert.ok(Math.abs(res.rate - 2.5) > 0.1, 'must not arithmetically average rates');
});

test('combines different attack speeds with unequal action counts by action time', () => {
  const rows = [
    { dps: 100, rate: 2, ready: true }, // 2 actions -> 1.0s
    { dps: 400, rate: 1, ready: true }, // 1 action  -> 1.0s
  ];
  const res = globalThis.SquireDPS.combine(rows, [2, 1]);

  assertClose(res.dps, 250, 'unequal-count dps');
  assertClose(res.rate, 1.5, 'unequal-count rate');
  assertShares(res.shares, [0.5, 0.5], 'unequal-count');

  // Guard against naive sum (500 / 3) and count-weighted average (200 / 5/3)
  assert.ok(Math.abs(res.dps - 500) > 1, 'must not naively add DPS');
  assert.ok(Math.abs(res.dps - 200) > 1, 'must not weight DPS by raw action count');
  assert.ok(Math.abs(res.rate - 3) > 0.1, 'must not naively add rates');
  assert.ok(Math.abs(res.rate - 5 / 3) > 0.05, 'must not weight rate by raw action count');
});

test('combines three skills with varying attack speeds and preserves weight scale invariance', () => {
  const rows = [
    { dps: 120, rate: 2, ready: true },   // w=2 -> 1.0s
    { dps: 300, rate: 1, ready: true },   // w=2 -> 2.0s
    { dps: 600, rate: 0.5, ready: true }, // w=1 -> 2.0s
  ];

  for (const weights of [
    [2, 2, 1],
    [20, 20, 10],
    [1, 1, 0.5],
  ]) {
    const res = globalThis.SquireDPS.combine(rows, weights);
    assertClose(res.dps, 384, `3-skill dps (${weights.join(',')})`);
    assertClose(res.rate, 1, `3-skill rate (${weights.join(',')})`);
    assertShares(res.shares, [0.2, 0.4, 0.4], `3-skill (${weights.join(',')})`);
  }
});

test('does not double-count identical skills when combined', () => {
  const rows = [
    { dps: 250, rate: 2.5, ready: true },
    { dps: 250, rate: 2.5, ready: true },
  ];
  const res = globalThis.SquireDPS.combine(rows, [3, 5]);

  assertClose(res.dps, 250, 'identical skills dps');
  assertClose(res.rate, 2.5, 'identical skills rate');
  assertShares(res.shares, [0.375, 0.625], 'identical skills');
});

test('allows zero-DPS ready skills and accounts for their action time', () => {
  const solo = globalThis.SquireDPS.combine([{ dps: 0, rate: 2, ready: true }]);
  assertClose(solo.dps, 0, 'solo zero-dps');
  assertClose(solo.rate, 2, 'solo zero-dps rate');
  assertShares(solo.shares, [1], 'solo zero-dps');

  const mixed = globalThis.SquireDPS.combine(
    [
      { dps: 0, rate: 2, ready: true },   // 0.5s
      { dps: 300, rate: 1, ready: true }, // 1.0s
    ],
    [1, 1]
  );
  assertClose(mixed.dps, 200, 'mixed zero-dps');
  assertClose(mixed.rate, 4 / 3, 'mixed zero-dps rate');
  assertShares(mixed.shares, [1 / 3, 2 / 3], 'mixed zero-dps');
});

test('default selection picks only the first valid ready skill when weights are omitted or undefined', () => {
  const simpleRows = [
    { dps: 180, rate: 1.5, ready: true },
    { dps: 400, rate: 2, ready: true },
  ];

  const omitted = globalThis.SquireDPS.combine(simpleRows);
  assertClose(omitted.dps, 180, 'default omitted dps');
  assertClose(omitted.rate, 1.5, 'default omitted rate');
  assertShares(omitted.shares, [1, 0], 'default omitted');

  const undef = globalThis.SquireDPS.combine(simpleRows, undefined);
  assertClose(undef.dps, 180, 'default undefined dps');
  assertClose(undef.rate, 1.5, 'default undefined rate');
  assertShares(undef.shares, [1, 0], 'default undefined');

  const mixedRows = [
    { dps: 999, rate: 2, ready: false },
    { dps: -10, rate: 2, ready: true },
    { dps: NaN, rate: 2, ready: true },
    { dps: Infinity, rate: 2, ready: true },
    { dps: 200, rate: 0, ready: true },
    { dps: 200, rate: -1, ready: true },
    { dps: 200, rate: Infinity, ready: true },
    { dps: 240, rate: 1.2, ready: true },
    { dps: 500, rate: 3, ready: true },
  ];
  const skipped = globalThis.SquireDPS.combine(mixedRows);
  assertClose(skipped.dps, 240, 'default skips invalid rows dps');
  assertClose(skipped.rate, 1.2, 'default skips invalid rows rate');
  assertShares(skipped.shares, [0, 0, 0, 0, 0, 0, 0, 1, 0], 'default skips invalid rows');

  const noneReady = globalThis.SquireDPS.combine([
    { dps: 100, rate: 1, ready: false },
    { dps: -5, rate: 1, ready: true },
    { dps: 100, rate: 0, ready: true },
  ]);
  assertEmptyResult(noneReady, 3, 'default with no valid ready rows');
});

test('explicit all-zero weights return null dps/rate and do not fall back to default selection', () => {
  const twoReady = [
    { dps: 100, rate: 2, ready: true },
    { dps: 250, rate: 1, ready: true },
  ];
  assertEmptyResult(globalThis.SquireDPS.combine(twoReady, [0, 0]), 2, 'explicit all-zero two rows');

  const oneReady = [{ dps: 150, rate: 1.5, ready: true }];
  assertEmptyResult(globalThis.SquireDPS.combine(oneReady, [0]), 1, 'explicit zero single row');

  const nonPositiveAndAbnormalWeights = [
    { dps: 100, rate: 1, ready: true },
    { dps: 200, rate: 1, ready: true },
    { dps: 300, rate: 1, ready: true },
    { dps: 400, rate: 1, ready: true },
    { dps: 500, rate: 1, ready: true },
  ];
  assertEmptyResult(
    globalThis.SquireDPS.combine(nonPositiveAndAbnormalWeights, [0, -2, NaN, Infinity, -Infinity]),
    5,
    'all non-positive or non-finite weights'
  );
});

test('handles empty rows array', () => {
  assertEmptyResult(globalThis.SquireDPS.combine([]), 0, 'empty rows omitted weights');
  assertEmptyResult(globalThis.SquireDPS.combine([], []), 0, 'empty rows empty weights');
  assertEmptyResult(globalThis.SquireDPS.combine([], [1, 2]), 0, 'empty rows with weights');
});

test('ignores invalid rows (unready, negative DPS, non-finite values, non-positive rate)', () => {
  const rows = [
    { dps: 999, rate: 2, ready: false },
    { dps: -0.01, rate: 2, ready: true },
    { dps: -100, rate: 2, ready: true },
    { dps: NaN, rate: 2, ready: true },
    { dps: Infinity, rate: 2, ready: true },
    { dps: -Infinity, rate: 2, ready: true },
    { dps: undefined, rate: 2, ready: true },
    { dps: 200, rate: 0, ready: true },
    { dps: 200, rate: -2, ready: true },
    { dps: 200, rate: NaN, ready: true },
    { dps: 200, rate: Infinity, ready: true },
    { dps: 200, rate: -Infinity, ready: true },
    { dps: 200, rate: undefined, ready: true },
    { dps: 100, rate: 2, ready: true }, // valid: w=2 -> 1.0s
    { dps: 400, rate: 1, ready: true }, // valid: w=1 -> 1.0s
  ];
  const weights = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1];
  const res = globalThis.SquireDPS.combine(rows, weights);

  assertClose(res.dps, 250, 'invalid rows ignored dps');
  assertClose(res.rate, 1.5, 'invalid rows ignored rate');
  assertShares(
    res.shares,
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.5],
    'invalid rows ignored'
  );
});

test('ignores non-positive and non-finite weights, and handles mismatched weights lengths', () => {
  const rows = [
    { dps: 900, rate: 1, ready: true },
    { dps: 900, rate: 1, ready: true },
    { dps: 900, rate: 1, ready: true },
    { dps: 900, rate: 1, ready: true },
    { dps: 900, rate: 1, ready: true },
    { dps: 900, rate: 1, ready: true },
    { dps: 100, rate: 2, ready: true },
    { dps: 400, rate: 1, ready: true },
  ];
  const weights = [0, -3, NaN, Infinity, -Infinity, undefined, 2, 1];
  const res = globalThis.SquireDPS.combine(rows, weights);

  assertClose(res.dps, 250, 'bad weights ignored dps');
  assertClose(res.rate, 1.5, 'bad weights ignored rate');
  assertShares(res.shares, [0, 0, 0, 0, 0, 0, 0.5, 0.5], 'bad weights ignored');

  // Positive weights only on invalid rows, zero weight on valid row -> null result
  const onlyInvalidSelected = globalThis.SquireDPS.combine(
    [
      { dps: 100, rate: 2, ready: true },
      { dps: 300, rate: 1, ready: false },
      { dps: -10, rate: 1, ready: true },
      { dps: 300, rate: 0, ready: true },
    ],
    [0, 5, 5, 5]
  );
  assertEmptyResult(onlyInvalidSelected, 4, 'positive weights only on invalid rows');

  // Shorter weights array than rows
  const shorter = globalThis.SquireDPS.combine(
    [
      { dps: 150, rate: 2, ready: true },
      { dps: 300, rate: 1, ready: true },
      { dps: 450, rate: 0.5, ready: true },
    ],
    [3]
  );
  assertClose(shorter.dps, 150, 'shorter weights dps');
  assertClose(shorter.rate, 2, 'shorter weights rate');
  assertShares(shorter.shares, [1, 0, 0], 'shorter weights');

  // Longer weights array than rows
  const longer = globalThis.SquireDPS.combine(
    [
      { dps: 100, rate: 2, ready: true },
      { dps: 400, rate: 1, ready: true },
    ],
    [2, 1, 10, 20]
  );
  assertClose(longer.dps, 250, 'longer weights dps');
  assertClose(longer.rate, 1.5, 'longer weights rate');
  assertShares(longer.shares, [0.5, 0.5], 'longer weights');
});

test('treats input rows and weights as strictly read-only', () => {
  const rows = deepFreeze([
    { dps: 100, rate: 2, ready: true },
    { dps: 400, rate: 1, ready: true },
    { dps: 300, rate: 1, ready: false },
  ]);
  const weights = deepFreeze([2, 1, 4]);
  const zeroWeights = deepFreeze([0, 0, 0]);

  const rowsSnapshot = JSON.parse(JSON.stringify(rows));
  const weightsSnapshot = JSON.parse(JSON.stringify(weights));
  const zeroWeightsSnapshot = JSON.parse(JSON.stringify(zeroWeights));

  const combined = globalThis.SquireDPS.combine(rows, weights);
  assertClose(combined.dps, 250, 'frozen explicit dps');
  assertClose(combined.rate, 1.5, 'frozen explicit rate');
  assertShares(combined.shares, [0.5, 0.5, 0], 'frozen explicit');

  const defaulted = globalThis.SquireDPS.combine(rows);
  assertClose(defaulted.dps, 100, 'frozen default dps');
  assertClose(defaulted.rate, 2, 'frozen default rate');
  assertShares(defaulted.shares, [1, 0, 0], 'frozen default');

  const zeroed = globalThis.SquireDPS.combine(rows, zeroWeights);
  assertEmptyResult(zeroed, 3, 'frozen all-zero');

  assert.deepEqual(rows, rowsSnapshot);
  assert.deepEqual(weights, weightsSnapshot);
  assert.deepEqual(zeroWeights, zeroWeightsSnapshot);

  // Mutating returned shares must not affect subsequent calls
  combined.shares[0] = 999;
  combined.shares.push(123);
  const repeat = globalThis.SquireDPS.combine(rows, weights);
  assertClose(repeat.dps, 250, 'repeat call dps');
  assertClose(repeat.rate, 1.5, 'repeat call rate');
  assertShares(repeat.shares, [0.5, 0.5, 0], 'repeat call');
});

test("cooldowns overlap filler actions without multiplying sustained dot",()=>{
 const {automatic,rotation}=globalThis.SquireDPS;
 const rows=[{ready:true,rate:2,hit_dps:100,dot_dps:10},{ready:true,rate:.2,action_rate:1,hit_dps:40,dot_dps:20}];
 assert.deepEqual(automatic(rows),[8,1]);
 const cycle=rotation(rows,[8,1]);
 assertClose(cycle.hit,120,"hit");
 assertClose(cycle.dot,12,"dot");
 assertClose(cycle.seconds,5,"duration");
 assertClose(cycle.rate,1.8,"frequency");
 assertClose(rotation(rows,[0,1]).dps,60,"solo");
 assertClose(rotation(rows,[1,1]).wait,3.5,"waiting");
 assert.equal(rotation(rows,[0,0]).dps,null);
});

console.log(`ok - ${passed} squire_dps tests passed`);
