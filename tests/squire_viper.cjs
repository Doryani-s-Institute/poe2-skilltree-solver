'use strict';

const assert = require('node:assert/strict');
const SquireViper = require('../src/frontend/js/squire_viper.js');

function makeHand(overrides) {
  return Object.assign(
    {
      crit: 0,
      bonus: 100,
      physical: [0, 0],
      fire: [0, 0],
      cold: [0, 0],
      lightning: [0, 0],
      chaos: [0, 0],
    },
    overrides
  );
}

function deepFreeze(obj) {
  if (obj && typeof obj === 'object') {
    Object.freeze(obj);
    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length; i += 1) {
      deepFreeze(obj[keys[i]]);
    }
  }
  return obj;
}

function createMockElement(tagName, ownerDocument) {
  const children = [];
  const attrs = Object.create(null);
  let textValue = '';

  const el = {
    tagName: tagName.toUpperCase(),
    ownerDocument: ownerDocument,
    className: '',
    children: children,
    attributes: attrs,
    get firstChild() {
      return children.length > 0 ? children[0] : null;
    },
    get textContent() {
      if (children.length === 0) {
        return textValue;
      }
      return children.map((child) => child.textContent).join('');
    },
    set textContent(value) {
      children.length = 0;
      textValue = String(value);
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx === -1) {
        throw new Error('Child not found');
      }
      children.splice(idx, 1);
      return child;
    },
    setAttribute(name, value) {
      if (String(name).toLowerCase() === 'style') {
        throw new Error('Forbidden: inline style injection');
      }
      attrs[name] = String(value);
    },
  };

  Object.defineProperty(el, 'innerHTML', {
    get() {
      throw new Error('Forbidden: innerHTML read');
    },
    set() {
      throw new Error('Forbidden: innerHTML write');
    },
  });

  Object.defineProperty(el, 'style', {
    get() {
      throw new Error('Forbidden: style property access');
    },
    set() {
      throw new Error('Forbidden: style property write');
    },
  });

  return el;
}

function createMockDocument() {
  const doc = {
    createElement(tagName) {
      if (String(tagName).toLowerCase() === 'style') {
        throw new Error('Forbidden: style element creation');
      }
      return createMockElement(tagName, doc);
    },
  };
  return doc;
}

function collectText(node) {
  if (!node) {
    return '';
  }
  if (node.children.length === 0) {
    return node.textContent;
  }
  return node.children.map(collectText).join('\n');
}

function findAll(node, predicate, out) {
  const list = out || [];
  if (predicate(node)) {
    list.push(node);
  }
  for (let i = 0; i < node.children.length; i += 1) {
    findAll(node.children[i], predicate, list);
  }
  return list;
}

// 1. 模块挂载与冻结检查
assert.equal(SquireViper, globalThis.SquireViper);
assert.equal(Object.isFrozen(SquireViper), true);
assert.deepEqual(Object.keys(SquireViper).sort(), ['calculate', 'render']);
assert.equal(typeof SquireViper.calculate, 'function');
assert.equal(typeof SquireViper.render, 'function');

// 2. 手工构造的整数范围（无暴击、双持）
{
  const input = deepFreeze({
    level: 19,
    strike: {
      main: makeHand({
        crit: 0,
        bonus: 100,
        physical: [100, 200],
        fire: [10, 30],
        cold: [20, 40],
        lightning: [5, 15],
        chaos: [15, 25],
      }),
      off: makeHand({
        crit: 0,
        bonus: 100,
        physical: [80, 120],
        fire: [0, 0],
        cold: [10, 30],
        lightning: [0, 20],
        chaos: [10, 30],
      }),
    },
    serpent: {
      main: makeHand({
        crit: 0,
        bonus: 150,
        physical: [40, 60],
        chaos: [60, 140],
      }),
      off: makeHand({
        crit: 0,
        bonus: 150,
        physical: [20, 40],
        chaos: [80, 120],
      }),
    },
  });

  const before = JSON.stringify(input);
  const res = SquireViper.calculate(input);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(res, {
    strike: { average: 190, main: 230, off: 150 },
    serpent: { average: 140, main: 150, off: 130 },
  });
}

// 3. 双持暴击期望（精确二进制小数倍率，无舍入误差）
{
  const input = deepFreeze({
    level: 20,
    strike: {
      main: makeHand({
        crit: 50,
        bonus: 200, // mult = 2.0
        physical: [100, 300], // mean = 200 -> 400
      }),
      off: makeHand({
        crit: 25,
        bonus: 200, // mult = 1.5
        physical: [60, 140],
        chaos: [40, 60], // sum = [100, 200], mean = 150 -> 225
      }),
    },
    serpent: {
      main: makeHand({
        crit: 100,
        bonus: 250, // mult = 3.5
        physical: [120, 240],
        chaos: [80, 160], // sum = [200, 400], mean = 300 -> 1050
      }),
      off: makeHand({
        crit: 50,
        bonus: 150, // mult = 1.75
        chaos: [50, 150], // mean = 100 -> 175
      }),
    },
  });

  const res = SquireViper.calculate(input);
  assert.deepEqual(res, {
    strike: { average: 312.5, main: 400, off: 225 },
    serpent: { average: 612.5, main: 1050, off: 175 },
  });
}

// 4. 单持暴击期望（off 为 null，不得除以 2）与原始精度保留
{
  const input = deepFreeze({
    level: 19,
    strike: {
      main: makeHand({
        crit: 48.69,
        bonus: 202,
        physical: [123, 245],
        fire: [11, 22],
        cold: [3, 7],
        lightning: [5, 19],
        chaos: [8, 17],
      }),
      off: null,
    },
    serpent: {
      main: makeHand({
        crit: 48.69,
        bonus: 202,
        physical: [90, 180],
        fire: [0, 0],
        cold: [0, 0],
        lightning: [0, 0],
        chaos: [110, 220],
      }),
      off: null,
    },
  });

  const strikeMean = (123 + 11 + 3 + 5 + 8 + (245 + 22 + 7 + 19 + 17)) / 2;
  const serpentMean = (90 + 110 + (180 + 220)) / 2;
  const critMult = 1 + (48.69 * 202) / 10000;
  const expectedStrike = strikeMean * critMult;
  const expectedSerpent = serpentMean * critMult;

  const res = SquireViper.calculate(input);
  assert.equal(res.strike.off, null);
  assert.equal(res.serpent.off, null);
  assert.equal(res.strike.main, expectedStrike);
  assert.equal(res.strike.average, expectedStrike);
  assert.equal(res.serpent.main, expectedSerpent);
  assert.equal(res.serpent.average, expectedSerpent);
  // 确认未提前四舍五入为 2 位小数
  assert.notEqual(res.strike.average, Number(res.strike.average.toFixed(2)));
}

// 5. 全零伤害与相等上下限边界值
{
  const input = deepFreeze({
    level: 1,
    strike: { main: makeHand({ crit: 0, bonus: 0, physical: [0, 0] }), off: null },
    serpent: { main: makeHand({ crit: 100, bonus: 0, chaos: [50, 50] }), off: null },
  });
  const res = SquireViper.calculate(input);
  assert.deepEqual(res, {
    strike: { average: 0, main: 0, off: null },
    serpent: { average: 50, main: 50, off: null },
  });
  assert.equal(Object.is(res.strike.average, 0), true);
}

// 6. 畸形输入均抛出 Error
{
  const validHand = makeHand({ crit: 48.69, bonus: 202, physical: [10, 20] });
  const baseValid = () => ({
    level: 19,
    strike: { main: Object.assign({}, validHand), off: Object.assign({}, validHand) },
    serpent: { main: Object.assign({}, validHand), off: Object.assign({}, validHand) },
  });

  const malformedCases = [
    null,
    undefined,
    'invalid',
    42,
    [],
    {},
    Object.assign(baseValid(), { level: undefined }),
    Object.assign(baseValid(), { level: 0 }),
    Object.assign(baseValid(), { level: -5 }),
    Object.assign(baseValid(), { level: 19.5 }),
    Object.assign(baseValid(), { level: NaN }),
    Object.assign(baseValid(), { level: Infinity }),
    Object.assign(baseValid(), { level: '19' }),
    Object.assign(baseValid(), { strike: null }),
    Object.assign(baseValid(), { serpent: undefined }),
    { level: 19, strike: { main: validHand }, serpent: { main: validHand, off: null } }, // 缺少 off
    { level: 19, strike: { main: validHand, off: false }, serpent: { main: validHand, off: null } },
    { level: 19, strike: { main: validHand, off: validHand }, serpent: { main: validHand, off: null } }, // 两段手数不匹配
    { level: 19, strike: { main: validHand, off: null }, serpent: { main: validHand, off: validHand } }, // 两段手数不匹配
    {
      level: 19,
      strike: { main: makeHand({ physical: [30, 10] }), off: null }, // 倒置范围
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: validHand, off: makeHand({ chaos: [5, 4] }) }, // 副手倒置范围
      serpent: { main: validHand, off: validHand },
    },
    {
      level: 19,
      strike: { main: makeHand({ fire: [-1, 10] }), off: null }, // 负伤害
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ cold: [10] }), off: null }, // 长度不为 2
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ lightning: [10, 20, 30] }), off: null }, // 长度不为 2
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ physical: [NaN, 10] }), off: null }, // 非有限
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ physical: [10, Infinity] }), off: null }, // 非有限
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ physical: ['10', 20] }), off: null }, // 非数值
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: {
        main: { crit: 10, bonus: 100, physical: [1, 2], fire: [0, 0], cold: [0, 0], lightning: [0, 0] }, // 缺少 chaos
        off: null,
      },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ crit: -0.1 }), off: null },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ crit: 100.01 }), off: null },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ crit: NaN }), off: null },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ bonus: -1 }), off: null },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ bonus: Infinity }), off: null },
      serpent: { main: validHand, off: null },
    },
    {
      level: 19,
      strike: { main: makeHand({ physical: [1e308, 1e308], fire: [1e308, 1e308] }), off: null }, // 求和溢出
      serpent: { main: validHand, off: null },
    },
  ];

  for (let i = 0; i < malformedCases.length; i += 1) {
    assert.throws(
      () => SquireViper.calculate(malformedCases[i]),
      Error,
      'Expected malformed case #' + i + ' to throw Error'
    );
  }
}

// 7. DOM 渲染（双持）：校验结构、数值、禁词、清空容器、无 innerHTML、无样式注入、无副作用
{
  const doc = createMockDocument();
  const container = doc.createElement('div');
  const staleNode = doc.createElement('p');
  staleNode.textContent = '旧内容';
  container.appendChild(staleNode);

  const input = deepFreeze({
    level: 19,
    strike: {
      main: makeHand({
        crit: 48.69,
        bonus: 202,
        physical: [100, 200],
        fire: [10, 20],
        cold: [5, 15],
        lightning: [0, 0],
        chaos: [35, 65],
      }),
      off: makeHand({
        crit: 42.5,
        bonus: 180,
        physical: [80, 140],
        fire: [0, 0],
        cold: [0, 0],
        lightning: [20, 40],
        chaos: [10, 20],
      }),
    },
    serpent: {
      main: makeHand({
        crit: 48.69,
        bonus: 202,
        physical: [50, 100],
        fire: [0, 0],
        cold: [0, 0],
        lightning: [0, 0],
        chaos: [150, 250],
      }),
      off: makeHand({
        crit: 42.5,
        bonus: 180,
        physical: [40, 80],
        fire: [0, 0],
        cold: [0, 0],
        lightning: [0, 0],
        chaos: [110, 190],
      }),
    },
  });

  const before = JSON.stringify(input);
  const expected = SquireViper.calculate(input);
  const returned = SquireViper.render(container, input);

  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(returned, expected);

  const fullText = collectText(container);
  assert.equal(fullText.includes('旧内容'), false);
  assert.equal(fullText.includes('毒蛇噬咬'), true);
  assert.equal(fullText.includes('19'), true);

  // 检查顶部 .sq-stats 结构（子 div 下 small 与 b）
  const statsBlocks = findAll(container, (n) => n.tagName === 'DIV' && n.className === 'sq-stats');
  assert.equal(statsBlocks.length, 1);
  assert.equal(statsBlocks[0].children.length, 2);

  const strikeStat = statsBlocks[0].children[0];
  const serpentStat = statsBlocks[0].children[1];
  assert.equal(strikeStat.tagName, 'DIV');
  assert.equal(strikeStat.children[0].tagName, 'SMALL');
  assert.equal(strikeStat.children[1].tagName, 'B');
  assert.equal(strikeStat.children[0].textContent.includes('打擊'), true);
  assert.equal(strikeStat.children[1].textContent, expected.strike.average.toFixed(2));

  assert.equal(serpentStat.tagName, 'DIV');
  assert.equal(serpentStat.children[0].tagName, 'SMALL');
  assert.equal(serpentStat.children[1].tagName, 'B');
  assert.equal(serpentStat.children[0].textContent.includes('蝮蛇'), true);
  assert.equal(serpentStat.children[1].textContent, expected.serpent.average.toFixed(2));

  // 检查 div.sq-table 包原生 table 且两列同时展示 打擊 与 蝮蛇
  const tableWraps = findAll(container, (n) => n.tagName === 'DIV' && n.className === 'sq-table');
  assert.equal(tableWraps.length, 1);
  assert.equal(tableWraps[0].children.length, 1);
  assert.equal(tableWraps[0].children[0].tagName, 'TABLE');

  const table = tableWraps[0].children[0];
  const headerCells = table.children[0].children[0].children.map((th) => th.textContent);
  assert.deepEqual(headerCells, ['项目', '打擊', '蝮蛇']);

  const rows = table.children[1].children.map((tr) => tr.children.map((td) => td.textContent));
  assert.equal(rows.length, 16);
  assert.deepEqual(rows[0], ['主手总伤害', '150 - 300', '200 - 350']);
  assert.deepEqual(rows[1], ['主手物理伤害', '100 - 200', '50 - 100']);
  assert.deepEqual(rows[2], ['主手火焰伤害', '10 - 20', '0 - 0']);
  assert.deepEqual(rows[3], ['主手冰冷伤害', '5 - 15', '0 - 0']);
  assert.deepEqual(rows[4], ['主手闪电伤害', '0 - 0', '0 - 0']);
  assert.deepEqual(rows[5], ['主手混沌伤害', '35 - 65', '150 - 250']);
  assert.deepEqual(rows[6], ['主手暴击率', '48.69%', '48.69%']);
  assert.deepEqual(rows[7], ['主手暴击伤害加成', '202%', '202%']);
  assert.deepEqual(rows[8], ['副手总伤害', '110 - 200', '150 - 270']);
  assert.deepEqual(rows[14], ['副手暴击率', '42.5%', '42.5%']);
  assert.deepEqual(rows[15], ['副手暴击伤害加成', '180%', '180%']);

  // 禁止出现总 DPS、循环、Boss、附加模拟等字样
  const forbidden = ['DPS', '循环', 'Boss', 'boss', '模拟'];
  for (let i = 0; i < forbidden.length; i += 1) {
    assert.equal(
      fullText.includes(forbidden[i]),
      false,
      'Rendered output must not contain: ' + forbidden[i]
    );
  }
}

// 8. DOM 渲染（单持）及异常时无副作用（不清空原容器）
{
  const doc = createMockDocument();
  const container = doc.createElement('div');
  const input = deepFreeze({
    level: 21,
    strike: {
      main: makeHand({ crit: 50, bonus: 200, physical: [100, 200] }),
      off: null,
    },
    serpent: {
      main: makeHand({ crit: 50, bonus: 200, chaos: [200, 400] }),
      off: null,
    },
  });

  const res = SquireViper.render(container, input);
  assert.deepEqual(res, {
    strike: { average: 300, main: 300, off: null },
    serpent: { average: 600, main: 600, off: null },
  });

  const table = findAll(container, (n) => n.tagName === 'TABLE')[0];
  const rows = table.children[1].children;
  assert.equal(rows.length, 8);
  assert.equal(collectText(container).includes('副手'), false);

  // 异常输入调用 render 时，原容器内容必须保持不变
  const snapshotBeforeError = collectText(container);
  assert.throws(() => SquireViper.render(container, { level: 0 }), Error);
  assert.equal(collectText(container), snapshotBeforeError);

  // 无效容器必须抛 Error
  assert.throws(() => SquireViper.render(null, input), Error);
}

console.log('squire_viper tests passed');
