(function () {
  'use strict';

  const DAMAGE_FIELDS = Object.freeze([
    Object.freeze({ key: 'physical', label: '物理伤害' }),
    Object.freeze({ key: 'fire', label: '火焰伤害' }),
    Object.freeze({ key: 'cold', label: '冰冷伤害' }),
    Object.freeze({ key: 'lightning', label: '闪电伤害' }),
    Object.freeze({ key: 'chaos', label: '混沌伤害' }),
  ]);

  function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  function normalizeZero(value) {
    return value === 0 ? 0 : value;
  }

  function assertFiniteNumber(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(label + ' 必须为有限数值');
    }
  }

  function validateRange(range, label) {
    if (!Array.isArray(range) || range.length !== 2) {
      throw new Error(label + ' 必须为长度为 2 的数值范围');
    }
    const min = range[0];
    const max = range[1];
    assertFiniteNumber(min, label + '[0]');
    assertFiniteNumber(max, label + '[1]');
    if (min < 0 || max < 0) {
      throw new Error(label + ' 不能为负数');
    }
    if (min > max) {
      throw new Error(label + ' 范围倒置');
    }
    return [normalizeZero(min), normalizeZero(max)];
  }

  function evaluateHand(hand, label) {
    if (!isRecord(hand)) {
      throw new Error(label + ' 必须为有效对象');
    }
    assertFiniteNumber(hand.crit, label + '.crit');
    if (hand.crit < 0 || hand.crit > 100) {
      throw new Error(label + '.crit 必须在 0 到 100 之间');
    }
    assertFiniteNumber(hand.bonus, label + '.bonus');
    if (hand.bonus < 0) {
      throw new Error(label + '.bonus 不能为负数');
    }

    let totalMin = 0;
    let totalMax = 0;
    for (let i = 0; i < DAMAGE_FIELDS.length; i += 1) {
      const key = DAMAGE_FIELDS[i].key;
      const pair = validateRange(hand[key], label + '.' + key);
      totalMin += pair[0];
      totalMax += pair[1];
    }

    if (!Number.isFinite(totalMin) || !Number.isFinite(totalMax)) {
      throw new Error(label + ' 总伤害超出有限数值范围');
    }

    const baseAverage = (totalMin + totalMax) / 2;
    const critFactor = 1 + (hand.crit * hand.bonus) / 10000;
    const average = normalizeZero(baseAverage * critFactor);
    if (!Number.isFinite(average)) {
      throw new Error(label + ' 计算结果非有限数值');
    }

    return {
      totalMin: normalizeZero(totalMin),
      totalMax: normalizeZero(totalMax),
      average: average,
    };
  }

  function validateSegment(segment, label) {
    if (!isRecord(segment)) {
      throw new Error(label + ' 必须为有效对象');
    }
    if (segment.off === undefined) {
      throw new Error(label + '.off 缺失（单持须显式传 null）');
    }
    if (segment.off !== null && !isRecord(segment.off)) {
      throw new Error(label + '.off 必须为对象或 null');
    }
    const main = evaluateHand(segment.main, label + '.main');
    const off = segment.off === null ? null : evaluateHand(segment.off, label + '.off');
    const average = off === null
      ? main.average
      : normalizeZero((main.average + off.average) / 2);

    if (!Number.isFinite(average)) {
      throw new Error(label + ' 平均伤害非有限数值');
    }

    return {
      average: average,
      main: main,
      off: off,
    };
  }

  function calculate(input) {
    if (!isRecord(input)) {
      throw new Error('输入必须为有效对象');
    }
    assertFiniteNumber(input.level, 'level');
    if (!Number.isInteger(input.level) || input.level < 1) {
      throw new Error('level 必须为正整数');
    }

    const strike = validateSegment(input.strike, 'strike');
    const serpent = validateSegment(input.serpent, 'serpent');

    if ((strike.off === null) !== (serpent.off === null)) {
      throw new Error('strike 与 serpent 的主副手数量不匹配');
    }

    return {
      strike: {
        average: strike.average,
        main: strike.main.average,
        off: strike.off === null ? null : strike.off.average,
      },
      serpent: {
        average: serpent.average,
        main: serpent.main.average,
        off: serpent.off === null ? null : serpent.off.average,
      },
    };
  }

  function formatPanelNumber(value) {
    const clean = normalizeZero(value);
    if (Number.isInteger(clean)) {
      return String(clean);
    }
    return String(Number(clean.toPrecision(12)));
  }

  function formatRange(min, max) {
    return formatPanelNumber(min) + ' - ' + formatPanelNumber(max);
  }

  function formatPercent(value) {
    return formatPanelNumber(value) + '%';
  }

  function formatFixed2(value) {
    return normalizeZero(value).toFixed(2);
  }

  function sumHandRange(hand) {
    let totalMin = 0;
    let totalMax = 0;
    for (let i = 0; i < DAMAGE_FIELDS.length; i += 1) {
      const range = hand[DAMAGE_FIELDS[i].key];
      totalMin += range[0];
      totalMax += range[1];
    }
    return [normalizeZero(totalMin), normalizeZero(totalMax)];
  }

  function createEl(doc, tag, className, text) {
    const el = doc.createElement(tag);
    if (className) {
      el.className = className;
    }
    if (text !== undefined) {
      el.textContent = text;
    }
    return el;
  }

  function appendStatTile(doc, statsEl, label, valueText) {
    const item = createEl(doc, 'div');
    item.appendChild(createEl(doc, 'small', '', label));
    item.appendChild(createEl(doc, 'b', '', valueText));
    statsEl.appendChild(item);
  }

  function appendRow(doc, tbody, label, strikeText, serpentText) {
    const tr = createEl(doc, 'tr');
    tr.appendChild(createEl(doc, 'td', '', label));
    tr.appendChild(createEl(doc, 'td', '', strikeText));
    tr.appendChild(createEl(doc, 'td', '', serpentText));
    tbody.appendChild(tr);
  }

  function appendHandRows(doc, tbody, prefix, strikeHand, serpentHand) {
    const strikeTotal = sumHandRange(strikeHand);
    const serpentTotal = sumHandRange(serpentHand);
    appendRow(
      doc,
      tbody,
      prefix + '总伤害',
      formatRange(strikeTotal[0], strikeTotal[1]),
      formatRange(serpentTotal[0], serpentTotal[1])
    );

    for (let i = 0; i < DAMAGE_FIELDS.length; i += 1) {
      const field = DAMAGE_FIELDS[i];
      const strikeRange = strikeHand[field.key];
      const serpentRange = serpentHand[field.key];
      appendRow(
        doc,
        tbody,
        prefix + field.label,
        formatRange(strikeRange[0], strikeRange[1]),
        formatRange(serpentRange[0], serpentRange[1])
      );
    }

    appendRow(
      doc,
      tbody,
      prefix + '暴击率',
      formatPercent(strikeHand.crit),
      formatPercent(serpentHand.crit)
    );
    appendRow(
      doc,
      tbody,
      prefix + '暴击伤害加成',
      formatPercent(strikeHand.bonus),
      formatPercent(serpentHand.bonus)
    );
  }

  function clearContainer(container) {
    if (typeof container.removeChild === 'function') {
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
      return;
    }
    container.replaceChildren();
  }

  function render(container, input) {
    if (!container || typeof container !== 'object' || typeof container.appendChild !== 'function') {
      throw new Error('container 必须为有效的 DOM 容器');
    }
    if (typeof container.removeChild !== 'function' && typeof container.replaceChildren !== 'function') {
      throw new Error('container 必须支持清空子节点');
    }
    const doc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createElement !== 'function') {
      throw new Error('缺少可用的 document 对象');
    }

    const result = calculate(input);

    const titleEl = createEl(doc, 'h3', '', '毒蛇噬咬（等级 ' + String(input.level) + '）');

    const statsEl = createEl(doc, 'div', 'sq-stats');
    appendStatTile(doc, statsEl, '打擊平均每次击中伤害', formatFixed2(result.strike.average));
    appendStatTile(doc, statsEl, '蝮蛇平均每次击中伤害', formatFixed2(result.serpent.average));

    const tableWrapEl = createEl(doc, 'div', 'sq-table');
    const tableEl = createEl(doc, 'table');

    const theadEl = createEl(doc, 'thead');
    const headerRow = createEl(doc, 'tr');
    headerRow.appendChild(createEl(doc, 'th', '', '项目'));
    headerRow.appendChild(createEl(doc, 'th', '', '打擊'));
    headerRow.appendChild(createEl(doc, 'th', '', '蝮蛇'));
    theadEl.appendChild(headerRow);
    tableEl.appendChild(theadEl);

    const tbodyEl = createEl(doc, 'tbody');
    appendHandRows(doc, tbodyEl, '主手', input.strike.main, input.serpent.main);
    if (input.strike.off !== null && input.serpent.off !== null) {
      appendHandRows(doc, tbodyEl, '副手', input.strike.off, input.serpent.off);
    }
    tableEl.appendChild(tbodyEl);
    tableWrapEl.appendChild(tableEl);

    clearContainer(container);
    container.appendChild(titleEl);
    container.appendChild(statsEl);
    container.appendChild(tableWrapEl);

    return result;
  }

  const api = Object.freeze({
    calculate: calculate,
    render: render,
  });

  if (typeof globalThis === 'object' && globalThis !== null) {
    globalThis.SquireViper = api;
  }
  if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
    module.exports = api;
  }
})();
