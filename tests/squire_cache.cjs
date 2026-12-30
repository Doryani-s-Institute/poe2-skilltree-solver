'use strict';

const assert = require('node:assert');
const exported = require('../src/frontend/js/squire_cache.js');

const SquireCache = globalThis.SquireCache;
assert.ok(SquireCache && typeof SquireCache.create === 'function');
assert.strictEqual(exported, SquireCache);

function makeSnapshot(overrides) {
  return Object.assign(
    {
      classId: 2,
      ascId: 'Stormweaver',
      nodes: { 101: 'main', 202: 'set1', 303: 'set2' },
      choices: { 101: 'int', 404: 'variant_a' },
    },
    overrides || {}
  );
}

function freezeSnapshot(snap) {
  return Object.freeze({
    classId: snap.classId,
    ascId: snap.ascId,
    nodes: Object.freeze(Object.assign({}, snap.nodes)),
    choices: Object.freeze(Object.assign({}, snap.choices)),
  });
}

// 1. 基础读写、未命中返回 undefined、键序无关与原始 JSON 标量结果
(function testBasicHitMissAndOrderInvariance() {
  const cache = SquireCache.create();
  const s1 = freezeSnapshot(makeSnapshot());
  assert.strictEqual(cache.get(s1), undefined);

  cache.put(s1, { dps: 12345, life: 2800, stats: [10, 20], active: true, note: null });

  // 不同属性插入顺序与 null 原型映射应命中同一键
  const nullNodes = Object.assign(Object.create(null), { 303: 'set2', 101: 'main', 202: 'set1' });
  const nullChoices = Object.assign(Object.create(null), { 404: 'variant_a', 101: 'int' });
  const sReordered = { classId: 2, ascId: 'Stormweaver', nodes: nullNodes, choices: nullChoices };
  assert.deepStrictEqual(cache.get(sReordered), {
    dps: 12345,
    life: 2800,
    stats: [10, 20],
    active: true,
    note: null,
  });

  // 合法 JSON 假值标量不得与未命中 undefined 混淆
  const sNull = makeSnapshot({ classId: 0 });
  const sZero = makeSnapshot({ classId: 1 });
  const sFalse = makeSnapshot({ classId: 3 });
  const sEmpty = makeSnapshot({ classId: 4 });
  cache.put(sNull, null);
  cache.put(sZero, 0);
  cache.put(sFalse, false);
  cache.put(sEmpty, '');
  assert.strictEqual(cache.get(sNull), null);
  assert.strictEqual(cache.get(sZero), 0);
  assert.strictEqual(cache.get(sFalse), false);
  assert.strictEqual(cache.get(sEmpty), '');
})();

// 2. 不同武器组、属性选择、变体、升华与职业精确隔离
(function testDimensionDiscrimination() {
  const cache = SquireCache.create(12);

  // 不同武器组（nodes 值不同）
  const wsMain = makeSnapshot({ nodes: { 101: 'main', 202: 'main' } });
  const wsSet1 = makeSnapshot({ nodes: { 101: 'main', 202: 'set1' } });
  const wsSet2 = makeSnapshot({ nodes: { 101: 'main', 202: 'set2' } });
  cache.put(wsMain, { tag: 'ws-main' });
  cache.put(wsSet1, { tag: 'ws-set1' });
  cache.put(wsSet2, { tag: 'ws-set2' });
  assert.deepStrictEqual(cache.get(wsMain), { tag: 'ws-main' });
  assert.deepStrictEqual(cache.get(wsSet1), { tag: 'ws-set1' });
  assert.deepStrictEqual(cache.get(wsSet2), { tag: 'ws-set2' });

  // 不同属性路径选择（choices 中属性不同）
  const attrStr = makeSnapshot({ choices: { 101: 'str', 404: 'variant_a' } });
  const attrDex = makeSnapshot({ choices: { 101: 'dex', 404: 'variant_a' } });
  const attrInt = makeSnapshot({ choices: { 101: 'int', 404: 'variant_a' } });
  cache.put(attrStr, { tag: 'str' });
  cache.put(attrDex, { tag: 'dex' });
  cache.put(attrInt, { tag: 'int' });
  assert.deepStrictEqual(cache.get(attrStr), { tag: 'str' });
  assert.deepStrictEqual(cache.get(attrDex), { tag: 'dex' });
  assert.deepStrictEqual(cache.get(attrInt), { tag: 'int' });

  // 不同变体（choices 中变体不同或缺失）
  const varA = makeSnapshot({ choices: { 101: 'int', 404: 'variant_a' } });
  const varB = makeSnapshot({ choices: { 101: 'int', 404: 'variant_b' } });
  const varNone = makeSnapshot({ choices: { 101: 'int' } });
  cache.put(varA, { tag: 'var-a' });
  cache.put(varB, { tag: 'var-b' });
  cache.put(varNone, { tag: 'var-none' });
  assert.deepStrictEqual(cache.get(varA), { tag: 'var-a' });
  assert.deepStrictEqual(cache.get(varB), { tag: 'var-b' });
  assert.deepStrictEqual(cache.get(varNone), { tag: 'var-none' });

  // 不同升华与职业
  const ascNone = makeSnapshot({ ascId: '' });
  const ascStorm = makeSnapshot({ ascId: 'Stormweaver' });
  const ascChrono = makeSnapshot({ ascId: 'Chronomancer' });
  const otherClass = makeSnapshot({ classId: 5, ascId: 'Stormweaver' });
  cache.put(ascNone, { tag: 'asc-none' });
  cache.put(ascStorm, { tag: 'asc-storm' });
  cache.put(ascChrono, { tag: 'asc-chrono' });
  cache.put(otherClass, { tag: 'class-5' });
  assert.deepStrictEqual(cache.get(ascNone), { tag: 'asc-none' });
  assert.deepStrictEqual(cache.get(ascStorm), { tag: 'asc-storm' });
  assert.deepStrictEqual(cache.get(ascChrono), { tag: 'asc-chrono' });
  assert.deepStrictEqual(cache.get(otherClass), { tag: 'class-5' });
})();

// 3. 异常 key、未知字段、不可安全序列化快照与结果禁用复用
(function testInvalidKeysAndResults() {
  const cache = SquireCache.create(2);
  const validA = makeSnapshot({ classId: 1 });
  const validB = makeSnapshot({ classId: 2 });
  cache.put(validA, { ok: 'A' });
  cache.put(validB, { ok: 'B' });

  const symSnap = makeSnapshot();
  symSnap[Symbol('extra')] = 1;

  const getterSnap = {
    classId: 2,
    ascId: 'Stormweaver',
    nodes: {},
    get choices() {
      return {};
    },
  };

  const nonEnumSnap = makeSnapshot();
  Object.defineProperty(nonEnumSnap, 'hidden', { value: 1, enumerable: false });

  class CustomSnap {
    constructor() {
      this.classId = 2;
      this.ascId = 'Stormweaver';
      this.nodes = {};
      this.choices = {};
    }
  }

  const invalidSnapshots = [
    null,
    undefined,
    42,
    'snap',
    [],
    new Date(),
    new CustomSnap(),
    { classId: 2, ascId: 'Stormweaver', nodes: {} }, // 缺 choices
    Object.assign(makeSnapshot(), { extra: 1 }), // 未知字段
    Object.assign(makeSnapshot(), { weaponSet: undefined }), // 未知字段值为 undefined
    symSnap,
    getterSnap,
    nonEnumSnap,
    makeSnapshot({ classId: 1.5 }),
    makeSnapshot({ classId: NaN }),
    makeSnapshot({ classId: Infinity }),
    makeSnapshot({ classId: '2' }),
    makeSnapshot({ classId: Number.MAX_SAFE_INTEGER + 1 }),
    makeSnapshot({ ascId: null }),
    makeSnapshot({ ascId: 1 }),
    makeSnapshot({ nodes: null }),
    makeSnapshot({ nodes: [] }),
    makeSnapshot({ nodes: new Map([[101, 'main']]) }),
    makeSnapshot({ nodes: { abc: 'main' } }),
    makeSnapshot({ nodes: { '-1': 'main' } }),
    makeSnapshot({ nodes: { '01': 'main' } }),
    makeSnapshot({ nodes: { '1.5': 'main' } }),
    makeSnapshot({ nodes: { '9007199254740992': 'main' } }),
    makeSnapshot({ nodes: { 101: 1 } }),
    makeSnapshot({ nodes: { 101: undefined } }),
    makeSnapshot({ choices: { ' 101': 'int' } }),
    makeSnapshot({ choices: { 101: null } }),
  ];

  for (let i = 0; i < invalidSnapshots.length; i += 1) {
    const bad = invalidSnapshots[i];
    cache.put(bad, { bad: i });
    assert.strictEqual(cache.get(bad), undefined);
  }

  // 异常写入不得逐出既有合法条目
  assert.deepStrictEqual(cache.get(validA), { ok: 'A' });
  assert.deepStrictEqual(cache.get(validB), { ok: 'B' });

  // 不可安全序列化结果不得入缓存，且覆盖同键时应清除旧缓存防误命中
  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  const sparse = [1, , 3]; // eslint-disable-line no-sparse-arrays
  const symResult = { ok: true };
  symResult[Symbol('s')] = 1;
  const getterResult = {
    get value() {
      return 1;
    },
  };

  const invalidResults = [
    undefined,
    NaN,
    Infinity,
    -Infinity,
    function () {},
    new Date(),
    new Map(),
    { a: undefined },
    { a: NaN },
    [1, undefined],
    sparse,
    cyclic,
    symResult,
    getterResult,
  ];

  for (let i = 0; i < invalidResults.length; i += 1) {
    cache.put(validA, { ok: 'fresh' });
    assert.deepStrictEqual(cache.get(validA), { ok: 'fresh' });
    cache.put(validA, invalidResults[i]);
    assert.strictEqual(cache.get(validA), undefined);
  }

  // 非正数或非法 limit 禁用缓存
  const disabledLimits = [0, -1, NaN, Infinity, 1.5, '6', null];
  for (let i = 0; i < disabledLimits.length; i += 1) {
    const disabled = SquireCache.create(disabledLimits[i]);
    disabled.put(validB, { ok: 1 });
    assert.strictEqual(disabled.get(validB), undefined);
  }
})();

// 4. 存取突变隔离（snapshot、入参 result、返回 result 及共享子引用）
(function testMutationIsolation() {
  const cache = SquireCache.create();
  const snap = makeSnapshot({ nodes: { 10: 'main' }, choices: { 10: 'str' } });
  const shared = { val: 42 };
  const payload = {
    dps: 1000,
    list: [{ id: 1 }, { id: 2 }],
    left: shared,
    right: shared,
  };
  Object.defineProperty(payload, '__proto__', {
    value: { marker: 1 },
    enumerable: true,
    writable: true,
    configurable: true,
  });

  cache.put(snap, payload);

  // 写入后修改原始 snapshot 与 payload
  snap.nodes[10] = 'set2';
  snap.choices[10] = 'dex';
  payload.dps = 999999;
  payload.list[0].id = 999;
  shared.val = -1;

  // 修改后的 snapshot 不应命中原条目
  assert.strictEqual(cache.get(snap), undefined);

  const originalSnap = makeSnapshot({ nodes: { 10: 'main' }, choices: { 10: 'str' } });
  const hit1 = cache.get(originalSnap);
  assert.strictEqual(hit1.dps, 1000);
  assert.strictEqual(hit1.list[0].id, 1);
  assert.strictEqual(hit1.left.val, 42);
  assert.strictEqual(hit1.right.val, 42);
  assert.strictEqual(Object.getPrototypeOf(hit1), Object.prototype);
  assert.deepStrictEqual(Object.getOwnPropertyDescriptor(hit1, '__proto__').value, { marker: 1 });
  assert.strictEqual(({}).marker, undefined);

  // 修改第一次 get 返回的对象，不得影响第二次 get
  hit1.dps = 0;
  hit1.list.push({ id: 3 });
  hit1.left.val = 7;

  const hit2 = cache.get(originalSnap);
  assert.notStrictEqual(hit1, hit2);
  assert.strictEqual(hit2.dps, 1000);
  assert.strictEqual(hit2.list.length, 2);
  assert.strictEqual(hit2.left.val, 42);
  assert.strictEqual(hit2.right.val, 42);
})();

// 5. 不同实例完全隔离（模拟新角色绑定或装备变更后宿主新建实例）
(function testInstanceIsolation() {
  const charCacheA = SquireCache.create();
  const charCacheB = SquireCache.create();
  const snap = makeSnapshot();

  charCacheA.put(snap, { dps: 50000 });
  assert.strictEqual(charCacheB.get(snap), undefined);

  charCacheB.put(snap, { dps: 88000 });
  assert.deepStrictEqual(charCacheA.get(snap), { dps: 50000 });
  assert.deepStrictEqual(charCacheB.get(snap), { dps: 88000 });

  charCacheA.clear();
  assert.strictEqual(charCacheA.get(snap), undefined);
  assert.deepStrictEqual(charCacheB.get(snap), { dps: 88000 });
})();

// 6. 回退复用与清空
(function testRollbackAndClear() {
  const cache = SquireCache.create(4);
  const step0 = makeSnapshot({ nodes: { 101: 'main' } });
  const step1 = makeSnapshot({ nodes: { 101: 'main', 202: 'main' } });
  const step2 = makeSnapshot({ nodes: { 101: 'main', 202: 'set1', 303: 'set1' } });

  cache.put(step0, { step: 0, dps: 100 });
  cache.put(step1, { step: 1, dps: 120 });
  cache.put(step2, { step: 2, dps: 145 });

  // 逐步回退到 step1 与 step0 应精确复用
  assert.deepStrictEqual(cache.get(step1), { step: 1, dps: 120 });
  assert.deepStrictEqual(cache.get(step0), { step: 0, dps: 100 });

  // 清空后全部失效，且实例可继续复用
  cache.clear();
  assert.strictEqual(cache.get(step0), undefined);
  assert.strictEqual(cache.get(step1), undefined);
  assert.strictEqual(cache.get(step2), undefined);

  cache.put(step0, { step: 0, dps: 101 });
  assert.deepStrictEqual(cache.get(step0), { step: 0, dps: 101 });
})();

// 7. 默认容量 limit=6 与 LRU 逐出及同键更新保活
(function testDefaultLimitAndLruEviction() {
  const defaultCache = SquireCache.create();
  const snaps = [];
  for (let i = 0; i < 7; i += 1) {
    snaps.push(makeSnapshot({ classId: i }));
  }

  for (let i = 0; i < 6; i += 1) {
    defaultCache.put(snaps[i], { idx: i });
  }
  // 访问 snaps[0] 提升为最新，使 snaps[1] 成为最旧
  assert.deepStrictEqual(defaultCache.get(snaps[0]), { idx: 0 });

  // 插入第 7 个条目，仅逐出 snaps[1]
  defaultCache.put(snaps[6], { idx: 6 });
  assert.strictEqual(defaultCache.get(snaps[1]), undefined);
  assert.deepStrictEqual(defaultCache.get(snaps[0]), { idx: 0 });
  for (let i = 2; i < 7; i += 1) {
    assert.deepStrictEqual(defaultCache.get(snaps[i]), { idx: i });
  }

  // 自定义小容量 LRU：更新已存在键应刷新热度且不误逐出
  const small = SquireCache.create(2);
  const a = makeSnapshot({ classId: 10 });
  const b = makeSnapshot({ classId: 11 });
  const c = makeSnapshot({ classId: 12 });

  small.put(a, { v: 'a1' });
  small.put(b, { v: 'b1' });
  small.put(a, { v: 'a2' }); // 更新 a，顺序变为 [b, a]
  small.put(c, { v: 'c1' }); // 逐出 b，保留 [a, c]

  assert.strictEqual(small.get(b), undefined);
  assert.deepStrictEqual(small.get(a), { v: 'a2' });
  assert.deepStrictEqual(small.get(c), { v: 'c1' });
})();
