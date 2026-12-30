(function (global) {
  'use strict';

  var STYLE_ID = 'tj-styles';
  var MAX_TARGETS = 3;
  var MAX_PICKER_RENDER = 60;
  var INSTANCE_SEQ = 0;

  var JEWEL_TYPES = {
    6: {
      type: 6,
      label: '英雄悲劇',
      rawName: '英雄悲劇',
      minSeed: 100,
      maxSeed: 8000
    },
    7: {
      type: 7,
      label: '不朽恨意',
      rawName: '不朽恨意',
      minSeed: 79,
      maxSeed: 30977
    }
  };

  var JEWEL_ORDER = [6, 7];

  // Lightweight Traditional-to-Simplified map for PoE2 notable search matching
  var T2S_FROM = '劇擊傷護體氣堅韌靈魂獻祭儀復蘇轉換額減閃燒凍電僕從戰吼詛記鋒銳鍛鑄聖潔墮鮮鐵鋼壘毀滅災榮耀虛無恆醒殘襲壓統領域賜禱誓審懲罰導學徒術獵衛騎劍錘雙單頭腳環鍊帶藥劑獲恢復轉觸發機率強度鄰遠投連鎖震盪暈癱瘓緩懼諷損儲備礎總並當每個數量層級階質變異腐褻瀆遺產傳精準運財富圍續時間範圍';
  var T2S_TO   = '剧击伤护体气坚韧灵魂献祭仪复苏转换额减闪烧冻电仆从战吼诅记锋锐锻铸圣洁堕鲜铁钢垒毁灭灾荣耀虚无恒醒残袭压统领域赐祷誓审惩罚导学徒术猎卫骑剑锤双单头脚环链带药剂获恢复转触发机率强度邻远投连锁震荡晕瘫痪缓惧讽损储备础总并当每个数量层级阶质变异腐亵渎遗产传精准运财富围续时间范围';
  var T2S_MAP = Object.create(null);
  for (var ci = 0; ci < T2S_FROM.length && ci < T2S_TO.length; ci++) {
    T2S_MAP[T2S_FROM.charAt(ci)] = T2S_TO.charAt(ci);
  }

  var ROOT_CLEANUPS = typeof WeakMap === 'function' ? new WeakMap() : null;

  function normalizeSearchText(str) {
    var s = String(str == null ? '' : str).toLowerCase();
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      out += T2S_MAP[ch] || ch;
    }
    return out;
  }

  function el(tag, className, attrs, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = attrs[k];
        if (v !== undefined && v !== null && v !== false) {
          node.setAttribute(k, v === true ? '' : String(v));
        }
      }
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function parsePositiveInt(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!/^\d+$/.test(s)) return NaN;
    var n = Number(s);
    return Number.isSafeInteger(n) ? n : NaN;
  }

  function clamp(num, min, max) {
    if (num < min) return min;
    if (num > max) return max;
    return num;
  }

  var CSS_TEXT = [
    '.tj-root,',
    '.tj-root *,',
    '.tj-root *::before,',
    '.tj-root *::after {',
    '  box-sizing: border-box;',
    '}',
    '.tj-root {',
    '  --tj-bg: #130f0c;',
    '  --tj-bg-elev: #1c1611;',
    '  --tj-bg-card: #221a14;',
    '  --tj-bg-input: #0e0b09;',
    '  --tj-border: #3d2e20;',
    '  --tj-border-strong: #6e5232;',
    '  --tj-gold: #d4af6a;',
    '  --tj-gold-bright: #ebd096;',
    '  --tj-gold-dim: #9c7d48;',
    '  --tj-text: #eee4d2;',
    '  --tj-text-muted: #b0a088;',
    '  --tj-ok-bg: #18291d;',
    '  --tj-ok-border: #497d56;',
    '  --tj-ok-text: #9be0a8;',
    '  --tj-err-bg: #2c1513;',
    '  --tj-err-border: #96443d;',
    '  --tj-err-text: #f2a9a2;',
    '  width: 100%;',
    '  max-width: 400px;',
    '  min-width: 0;',
    '  background: radial-gradient(circle at top right, #231a12 0%, var(--tj-bg) 62%);',
    '  color: var(--tj-text);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 8px;',
    '  padding: 12px;',
    '  font-family: "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif;',
    '  font-size: 13px;',
    '  line-height: 1.45;',
    '  overflow-x: hidden;',
    '  -webkit-font-smoothing: antialiased;',
    '}',
    '.tj-header {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  gap: 8px;',
    '  padding-bottom: 8px;',
    '  border-bottom: 1px solid var(--tj-border);',
    '  margin-bottom: 10px;',
    '}',
    '.tj-title {',
    '  margin: 0;',
    '  font-size: 15px;',
    '  font-weight: 700;',
    '  letter-spacing: 0.4px;',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-badge-range {',
    '  font-size: 11px;',
    '  color: var(--tj-gold);',
    '  background: #241b13;',
    '  border: 1px solid var(--tj-border-strong);',
    '  border-radius: 999px;',
    '  padding: 2px 8px;',
    '  white-space: nowrap;',
    '}',
    '.tj-notice {',
    '  margin: 0 0 10px 0;',
    '  padding: 7px 9px;',
    '  background: #20170f;',
    '  border: 1px solid #594126;',
    '  border-left: 3px solid var(--tj-gold);',
    '  border-radius: 4px;',
    '  font-size: 12px;',
    '  color: #e4cfa2;',
    '  line-height: 1.4;',
    '}',
    '.tj-jewel-group {',
    '  display: grid;',
    '  grid-template-columns: 1fr 1fr;',
    '  gap: 6px;',
    '  margin-bottom: 10px;',
    '}',
    '.tj-jewel-btn {',
    '  appearance: none;',
    '  display: flex;',
    '  flex-direction: column;',
    '  align-items: center;',
    '  justify-content: center;',
    '  gap: 1px;',
    '  min-height: 40px;',
    '  padding: 6px 8px;',
    '  background: var(--tj-bg-elev);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 6px;',
    '  color: var(--tj-text-muted);',
    '  cursor: pointer;',
    '  font-family: inherit;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;',
    '}',
    '.tj-jewel-btn:hover {',
    '  border-color: var(--tj-border-strong);',
    '  color: var(--tj-text);',
    '}',
    '.tj-jewel-btn[aria-checked="true"] {',
    '  background: linear-gradient(180deg, #352718 0%, #241a10 100%);',
    '  border-color: var(--tj-gold);',
    '  color: var(--tj-gold-bright);',
    '  box-shadow: inset 0 0 0 1px rgba(235, 208, 150, 0.18);',
    '}',
    '.tj-jewel-sub {',
    '  font-size: 11px;',
    '  font-weight: 400;',
    '  color: var(--tj-text-muted);',
    '}',
    '.tj-jewel-btn[aria-checked="true"] .tj-jewel-sub {',
    '  color: var(--tj-gold);',
    '}',
    '.tj-tabs {',
    '  display: grid;',
    '  grid-template-columns: 1fr 1fr;',
    '  gap: 4px;',
    '  padding: 3px;',
    '  background: var(--tj-bg-input);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 6px;',
    '  margin-bottom: 10px;',
    '}',
    '.tj-tab {',
    '  appearance: none;',
    '  min-height: 34px;',
    '  padding: 6px 8px;',
    '  border: 1px solid transparent;',
    '  border-radius: 4px;',
    '  background: transparent;',
    '  color: var(--tj-text-muted);',
    '  font-family: inherit;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  cursor: pointer;',
    '  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;',
    '}',
    '.tj-tab:hover {',
    '  color: var(--tj-text);',
    '}',
    '.tj-tab[aria-selected="true"] {',
    '  background: #2b2016;',
    '  border-color: var(--tj-border-strong);',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-panel[hidden] {',
    '  display: none;',
    '}',
    '.tj-field {',
    '  margin-bottom: 9px;',
    '}',
    '.tj-label-row {',
    '  display: flex;',
    '  align-items: baseline;',
    '  justify-content: space-between;',
    '  gap: 6px;',
    '  margin-bottom: 4px;',
    '}',
    '.tj-label {',
    '  font-size: 12px;',
    '  font-weight: 600;',
    '  color: var(--tj-gold);',
    '}',
    '.tj-hint {',
    '  font-size: 11px;',
    '  color: var(--tj-text-muted);',
    '}',
    '.tj-row {',
    '  display: flex;',
    '  align-items: stretch;',
    '  gap: 6px;',
    '}',
    '.tj-select,',
    '.tj-input {',
    '  width: 100%;',
    '  min-width: 0;',
    '  min-height: 36px;',
    '  padding: 6px 9px;',
    '  background: var(--tj-bg-input);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 5px;',
    '  color: var(--tj-text);',
    '  font-family: inherit;',
    '  font-size: 13px;',
    '  transition: border-color 0.15s ease;',
    '}',
    '.tj-select:hover,',
    '.tj-input:hover {',
    '  border-color: var(--tj-border-strong);',
    '}',
    '.tj-select:disabled,',
    '.tj-input:disabled {',
    '  opacity: 0.55;',
    '  cursor: not-allowed;',
    '}',
    '.tj-input[aria-invalid="true"] {',
    '  border-color: var(--tj-err-border);',
    '}',
    '.tj-btn {',
    '  appearance: none;',
    '  display: inline-flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  min-height: 36px;',
    '  padding: 6px 12px;',
    '  border-radius: 5px;',
    '  border: 1px solid var(--tj-border-strong);',
    '  background: #271d14;',
    '  color: var(--tj-text);',
    '  font-family: inherit;',
    '  font-size: 13px;',
    '  font-weight: 600;',
    '  white-space: nowrap;',
    '  cursor: pointer;',
    '  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;',
    '}',
    '.tj-btn:hover:not(:disabled) {',
    '  background: #33261a;',
    '  border-color: var(--tj-gold);',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-btn:disabled {',
    '  opacity: 0.45;',
    '  cursor: not-allowed;',
    '}',
    '.tj-btn-primary {',
    '  background: linear-gradient(180deg, #8b6834 0%, #5e441e 100%);',
    '  border-color: var(--tj-gold);',
    '  color: #fdf4df;',
    '}',
    '.tj-btn-primary:hover:not(:disabled) {',
    '  background: linear-gradient(180deg, #9d773d 0%, #6f5023 100%);',
    '  border-color: var(--tj-gold-bright);',
    '  color: #ffffff;',
    '}',
    '.tj-btn-danger {',
    '  background: #3c1b18;',
    '  border-color: #9e4b43;',
    '  color: #f6c2bc;',
    '}',
    '.tj-btn-danger:hover:not(:disabled) {',
    '  background: #4e221e;',
    '  border-color: #cc655b;',
    '  color: #ffe2df;',
    '}',
    '.tj-btn-sm {',
    '  min-height: 28px;',
    '  padding: 3px 8px;',
    '  font-size: 12px;',
    '}',
    '.tj-btn-full {',
    '  width: 100%;',
    '}',
    '.tj-root button:focus-visible,',
    '.tj-root input:focus-visible,',
    '.tj-root select:focus-visible {',
    '  outline: 2px solid var(--tj-gold-bright);',
    '  outline-offset: 2px;',
    '}',
    '.tj-error {',
    '  margin: 6px 0 8px 0;',
    '  padding: 7px 9px;',
    '  background: var(--tj-err-bg);',
    '  border: 1px solid var(--tj-err-border);',
    '  border-radius: 5px;',
    '  color: var(--tj-err-text);',
    '  font-size: 12px;',
    '}',
    '.tj-error[hidden] {',
    '  display: none;',
    '}',
    '.tj-status-bar {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  flex-wrap: wrap;',
    '  gap: 6px;',
    '  margin: 8px 0 6px 0;',
    '  font-size: 12px;',
    '  color: var(--tj-text-muted);',
    '}',
    '.tj-filter-check {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  gap: 5px;',
    '  font-size: 12px;',
    '  color: var(--tj-text);',
    '  cursor: pointer;',
    '  user-select: none;',
    '}',
    '.tj-filter-check input {',
    '  accent-color: var(--tj-gold);',
    '  margin: 0;',
    '}',
    '.tj-list {',
    '  list-style: none;',
    '  margin: 0;',
    '  padding: 0;',
    '  display: flex;',
    '  flex-direction: column;',
    '  gap: 6px;',
    '  max-height: 360px;',
    '  overflow-y: auto;',
    '}',
    '.tj-card {',
    '  background: var(--tj-bg-card);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 6px;',
    '  padding: 8px 9px;',
    '}',
    '.tj-card-allocated {',
    '  border-left: 3px solid var(--tj-ok-border);',
    '}',
    '.tj-card-matched {',
    '  border-color: var(--tj-gold-dim);',
    '}',
    '.tj-card-head {',
    '  display: flex;',
    '  align-items: flex-start;',
    '  justify-content: space-between;',
    '  gap: 8px;',
    '  margin-bottom: 4px;',
    '}',
    '.tj-card-names {',
    '  min-width: 0;',
    '  flex: 1;',
    '  font-size: 13px;',
    '  line-height: 1.35;',
    '  word-break: break-word;',
    '}',
    '.tj-orig-name {',
    '  color: var(--tj-text-muted);',
    '}',
    '.tj-arrow {',
    '  color: var(--tj-gold-dim);',
    '  margin: 0 5px;',
    '  font-weight: 700;',
    '}',
    '.tj-new-name {',
    '  color: var(--tj-gold-bright);',
    '  font-weight: 700;',
    '}',
    '.tj-card-tags {',
    '  display: inline-flex;',
    '  flex-wrap: wrap;',
    '  gap: 4px;',
    '  margin-left: 5px;',
    '  vertical-align: middle;',
    '}',
    '.tj-tag {',
    '  display: inline-block;',
    '  padding: 1px 5px;',
    '  border-radius: 3px;',
    '  font-size: 10px;',
    '  font-weight: 600;',
    '  line-height: 1.35;',
    '}',
    '.tj-tag-alloc {',
    '  background: var(--tj-ok-bg);',
    '  border: 1px solid var(--tj-ok-border);',
    '  color: var(--tj-ok-text);',
    '}',
    '.tj-tag-match {',
    '  background: #302413;',
    '  border: 1px solid var(--tj-gold);',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-card-desc {',
    '  margin: 0;',
    '  font-size: 12px;',
    '  color: #d8ccb8;',
    '  white-space: pre-line;',
    '  word-break: break-word;',
    '}',
    '.tj-empty {',
    '  padding: 14px 10px;',
    '  text-align: center;',
    '  color: var(--tj-text-muted);',
    '  background: var(--tj-bg-elev);',
    '  border: 1px dashed var(--tj-border);',
    '  border-radius: 6px;',
    '  font-size: 12px;',
    '}',
    '.tj-picker {',
    '  position: relative;',
    '}',
    '.tj-picker-list {',
    '  position: relative;',
    '  z-index: 2;',
    '  margin-top: 4px;',
    '  max-height: 190px;',
    '  overflow-y: auto;',
    '  background: #120e0b;',
    '  border: 1px solid var(--tj-border-strong);',
    '  border-radius: 5px;',
    '  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);',
    '}',
    '.tj-picker-list[hidden] {',
    '  display: none;',
    '}',
    '.tj-picker-opt {',
    '  display: block;',
    '  width: 100%;',
    '  text-align: left;',
    '  padding: 7px 9px;',
    '  background: transparent;',
    '  border: 0;',
    '  border-bottom: 1px solid #261d15;',
    '  color: var(--tj-text);',
    '  font-family: inherit;',
    '  cursor: pointer;',
    '}',
    '.tj-picker-opt:last-child {',
    '  border-bottom: 0;',
    '}',
    '.tj-picker-opt:hover:not(:disabled),',
    '.tj-picker-opt.tj-picker-active:not(:disabled) {',
    '  background: #2b2015;',
    '}',
    '.tj-picker-opt:disabled {',
    '  opacity: 0.45;',
    '  cursor: not-allowed;',
    '}',
    '.tj-picker-opt-top {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  gap: 6px;',
    '  font-size: 12px;',
    '  font-weight: 600;',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-picker-opt-desc {',
    '  margin-top: 2px;',
    '  font-size: 11px;',
    '  color: var(--tj-text-muted);',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '  white-space: nowrap;',
    '}',
    '.tj-picker-note {',
    '  padding: 6px 9px;',
    '  font-size: 11px;',
    '  color: var(--tj-text-muted);',
    '  text-align: center;',
    '}',
    '.tj-targets {',
    '  list-style: none;',
    '  margin: 6px 0 0 0;',
    '  padding: 0;',
    '  display: flex;',
    '  flex-direction: column;',
    '  gap: 6px;',
    '}',
    '.tj-target-row {',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: space-between;',
    '  gap: 6px;',
    '  padding: 6px 8px;',
    '  background: var(--tj-bg-card);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 5px;',
    '}',
    '.tj-target-info {',
    '  min-width: 0;',
    '  flex: 1;',
    '}',
    '.tj-target-name {',
    '  font-size: 12px;',
    '  font-weight: 600;',
    '  color: var(--tj-gold-bright);',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '  white-space: nowrap;',
    '}',
    '.tj-target-desc {',
    '  font-size: 11px;',
    '  color: var(--tj-text-muted);',
    '  overflow: hidden;',
    '  text-overflow: ellipsis;',
    '  white-space: nowrap;',
    '}',
    '.tj-target-ctrl {',
    '  display: inline-flex;',
    '  align-items: center;',
    '  gap: 4px;',
    '  flex-shrink: 0;',
    '}',
    '.tj-qty-btn {',
    '  appearance: none;',
    '  width: 26px;',
    '  height: 26px;',
    '  padding: 0;',
    '  background: #17120d;',
    '  border: 1px solid var(--tj-border-strong);',
    '  border-radius: 4px;',
    '  color: var(--tj-gold-bright);',
    '  font-size: 14px;',
    '  line-height: 1;',
    '  cursor: pointer;',
    '}',
    '.tj-qty-btn:hover:not(:disabled) {',
    '  border-color: var(--tj-gold);',
    '  background: #2b2016;',
    '}',
    '.tj-qty-btn:disabled {',
    '  opacity: 0.4;',
    '  cursor: not-allowed;',
    '}',
    '.tj-qty-input {',
    '  width: 40px;',
    '  height: 26px;',
    '  padding: 2px 4px;',
    '  text-align: center;',
    '  background: var(--tj-bg-input);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 4px;',
    '  color: var(--tj-text);',
    '  font-family: inherit;',
    '  font-size: 12px;',
    '}',
    '.tj-rm-btn {',
    '  appearance: none;',
    '  width: 26px;',
    '  height: 26px;',
    '  padding: 0;',
    '  background: transparent;',
    '  border: 1px solid transparent;',
    '  border-radius: 4px;',
    '  color: var(--tj-text-muted);',
    '  font-size: 15px;',
    '  line-height: 1;',
    '  cursor: pointer;',
    '}',
    '.tj-rm-btn:hover {',
    '  color: var(--tj-err-text);',
    '  border-color: var(--tj-err-border);',
    '  background: var(--tj-err-bg);',
    '}',
    '.tj-actions {',
    '  display: flex;',
    '  gap: 6px;',
    '  margin-top: 8px;',
    '}',
    '.tj-progress-wrap {',
    '  margin-top: 8px;',
    '}',
    '.tj-progress-wrap[hidden] {',
    '  display: none;',
    '}',
    '.tj-progress-head {',
    '  display: flex;',
    '  justify-content: space-between;',
    '  font-size: 11px;',
    '  color: var(--tj-text-muted);',
    '  margin-bottom: 4px;',
    '}',
    '.tj-progress-track {',
    '  width: 100%;',
    '  height: 7px;',
    '  background: var(--tj-bg-input);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 999px;',
    '  overflow: hidden;',
    '}',
    '.tj-progress-fill {',
    '  height: 100%;',
    '  width: 0%;',
    '  background: linear-gradient(90deg, #9c7538 0%, #e8c782 100%);',
    '  transition: width 0.08s linear;',
    '}',
    '.tj-result-item {',
    '  flex-shrink: 0;',
    '  display: flex;',
    '  align-items: stretch;',
    '  gap: 6px;',
    '  background: var(--tj-bg-card);',
    '  border: 1px solid var(--tj-border);',
    '  border-radius: 6px;',
    '  overflow: hidden;',
    '}',
    '.tj-result-item:hover {',
    '  border-color: var(--tj-gold);',
    '}',
    '.tj-result-main {',
    '  appearance: none;',
    '  flex: 1;',
    '  min-width: 0;',
    '  text-align: left;',
    '  padding: 8px 9px;',
    '  background: transparent;',
    '  border: 0;',
    '  color: var(--tj-text);',
    '  font-family: inherit;',
    '  cursor: pointer;',
    '}',
    '.tj-result-main:hover {',
    '  background: #2b2117;',
    '}',
    '.tj-result-top {',
    '  display: flex;',
    '  align-items: center;',
    '  flex-wrap: wrap;',
    '  gap: 6px;',
    '  margin-bottom: 3px;',
    '}',
    '.tj-result-socket {',
    '  padding: 1px 6px;',
    '  border-radius: 3px;',
    '  background: #2f2317;',
    '  border: 1px solid var(--tj-border-strong);',
    '  color: var(--tj-gold);',
    '  font-size: 11px;',
    '  font-weight: 700;',
    '}',
    '.tj-result-seed {',
    '  font-size: 13px;',
    '  font-weight: 700;',
    '  color: var(--tj-gold-bright);',
    '}',
    '.tj-result-hits {',
    '  display: flex;',
    '  flex-wrap: wrap;',
    '  gap: 4px;',
    '}',
    '.tj-hit-pill {',
    '  display: inline-block;',
    '  padding: 1px 6px;',
    '  border-radius: 999px;',
    '  background: #17120d;',
    '  border: 1px solid var(--tj-border);',
    '  color: #dfd0b4;',
    '  font-size: 11px;',
    '}',
    '.tj-result-side {',
    '  display: flex;',
    '  align-items: center;',
    '  padding: 6px 6px 6px 0;',
    '}',
    '@media (max-width: 480px) {',
    '  .tj-root {',
    '    max-width: 100%;',
    '    padding: 10px;',
    '    border-radius: 6px;',
    '  }',
    '  .tj-select,',
    '  .tj-input {',
    '    min-height: 40px;',
    '    font-size: 14px;',
    '  }',
    '  .tj-btn {',
    '    min-height: 40px;',
    '  }',
    '  .tj-btn-sm {',
    '    min-height: 32px;',
    '  }',
    '}'
  ].join('\n');

  function ensureStyles() {
    if (typeof document === 'undefined') return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS_TEXT;
    (document.head || document.documentElement).appendChild(style);
  }

  function mountTimeless(root, api) {
    if (!root || root.nodeType !== 1) {
      throw new TypeError('mountTimeless requires a valid DOM Element as root');
    }
    if (!api || typeof api !== 'object') {
      throw new TypeError('mountTimeless requires an api object');
    }

    ensureStyles();

    if (ROOT_CLEANUPS && ROOT_CLEANUPS.has(root)) {
      try {
        ROOT_CLEANUPS.get(root)();
      } catch (_) {}
      ROOT_CLEANUPS.delete(root);
    }

    var instId = 'tj-' + (++INSTANCE_SEQ);
    var sockets = Array.isArray(api.sockets) ? api.sockets.slice() : [];
    var socketMap = Object.create(null);
    for (var si = 0; si < sockets.length; si++) {
      var sk = sockets[si];
      if (sk && sk.id != null) {
        socketMap[String(sk.id)] = sk.code != null ? String(sk.code) : ('#' + sk.id);
      }
    }

    var poolCache = Object.create(null);
    var poolMapCache = Object.create(null);

    function getPool(type) {
      var key = String(type);
      if (poolCache[key]) return poolCache[key];
      var raw = [];
      try {
        var res = typeof api.pool === 'function' ? api.pool(type) : [];
        if (Array.isArray(res)) raw = res;
      } catch (_) {
        raw = [];
      }
      var list = [];
      var byId = Object.create(null);
      for (var i = 0; i < raw.length; i++) {
        var item = raw[i];
        if (!item || item.id == null) continue;
        var idStr = String(item.id);
        var nameStr = item.name != null ? String(item.name) : idStr;
        var textStr = item.text != null ? String(item.text) : '';
        var entry = {
          id: idStr,
          name: nameStr,
          text: textStr,
          _search: normalizeSearchText(nameStr + ' ' + textStr + ' ' + idStr + ' ' + [item.cn, item.en].flat().join(' '))
        };
        list.push(entry);
        byId[idStr] = entry;
      }
      poolCache[key] = list;
      poolMapCache[key] = byId;
      return list;
    }

    function getPoolMap(type) {
      getPool(type);
      return poolMapCache[String(type)] || Object.create(null);
    }

    var state = {
      type: 6,
      mode: 'lookup', // 'lookup' | 'search'
      lookupSocketId: sockets.length > 0 ? sockets[0].id : null,
      lookupSeed: '',
      lookupItems: null,
      lookupOnlyAllocated: false,
      lookupHighlightIds: Object.create(null),
      searchSocketId: 0, // 0 = all sockets
      targets: [], // [{ id, min }]
      pickerQuery: '',
      pickerOpen: false,
      pickerActiveIdx: -1,
      searching: false,
      searchToken: 0,
      abortController: null,
      searchResults: null,
      searchStatusText: ''
    };

    clearNode(root);

    var container = el('section', 'tj-root', {
      'aria-label': '军团珠宝查询面板',
      'data-tj-instance': instId
    });

    // Header
    var header = el('div', 'tj-header');
    var title = el('h2', 'tj-title', { id: instId + '-title' }, '军团珠宝查询');
    var rangeBadge = el('span', 'tj-badge-range', { 'data-tj-range': '' });
    header.appendChild(title);
    header.appendChild(rangeBadge);
    container.appendChild(header);

    // Base notable notice (required)
    var notice = el(
      'p',
      'tj-notice',
      { role: 'note' },
      '只查基础大点，不含亵渎与基石。反查排除涂油专属点，按命中数最多显示 100 条。'
    );
    container.appendChild(notice);

    // Jewel type radio group
    var jewelGroup = el('div', 'tj-jewel-group', {
      role: 'radiogroup',
      'aria-label': '选择军团珠宝类型'
    });
    var jewelBtns = Object.create(null);
    for (var ji = 0; ji < JEWEL_ORDER.length; ji++) {
      (function (jType) {
        var meta = JEWEL_TYPES[jType];
        var btn = el('button', 'tj-jewel-btn', {
          type: 'button',
          role: 'radio',
          'aria-checked': jType === state.type ? 'true' : 'false',
          'data-tj-type': String(jType)
        });
        btn.appendChild(el('span', null, null, meta.label));
        btn.appendChild(el('span', 'tj-jewel-sub', null, meta.minSeed + '–' + meta.maxSeed));
        btn.addEventListener('click', function () {
          setJewelType(jType);
        });
        jewelBtns[jType] = btn;
        jewelGroup.appendChild(btn);
      })(JEWEL_ORDER[ji]);
    }
    container.appendChild(jewelGroup);

    // Mode tabs
    var tabList = el('div', 'tj-tabs', {
      role: 'tablist',
      'aria-label': '查询模式'
    });
    var tabLookup = el('button', 'tj-tab', {
      type: 'button',
      role: 'tab',
      id: instId + '-tab-lookup',
      'aria-selected': 'true',
      'aria-controls': instId + '-panel-lookup',
      'data-tj-tab': 'lookup'
    }, '单孔查询');
    var tabSearch = el('button', 'tj-tab', {
      type: 'button',
      role: 'tab',
      id: instId + '-tab-search',
      'aria-selected': 'false',
      'aria-controls': instId + '-panel-search',
      tabindex: '-1',
      'data-tj-tab': 'search'
    }, '目标反查');
    tabList.appendChild(tabLookup);
    tabList.appendChild(tabSearch);
    container.appendChild(tabList);

    // ========================
    // Panel 1: Single Lookup
    // ========================
    var panelLookup = el('div', 'tj-panel', {
      role: 'tabpanel',
      id: instId + '-panel-lookup',
      'aria-labelledby': instId + '-tab-lookup'
    });

    var lookupForm = el('form', null, { novalidate: '' });

    // Socket select + Focus button
    var socketField = el('div', 'tj-field');
    var socketLabelRow = el('div', 'tj-label-row');
    socketLabelRow.appendChild(el('label', 'tj-label', { for: instId + '-lookup-socket' }, '珠宝孔位'));
    socketLabelRow.appendChild(el('span', 'tj-hint', null, sockets.length > 0 ? ('共 ' + sockets.length + ' 孔') : '无孔位'));
    socketField.appendChild(socketLabelRow);

    var socketRow = el('div', 'tj-row');
    var lookupSocketSelect = el('select', 'tj-select', {
      id: instId + '-lookup-socket',
      'aria-label': '选择珠宝孔位',
      'data-tj-lookup-socket': ''
    });
    if (sockets.length === 0) {
      lookupSocketSelect.appendChild(el('option', null, { value: '' }, '暂无可用孔位'));
      lookupSocketSelect.disabled = true;
    } else {
      for (var lsi = 0; lsi < sockets.length; lsi++) {
        var ls = sockets[lsi];
        lookupSocketSelect.appendChild(
          el('option', null, { value: String(ls.id) }, String(ls.code != null ? ls.code : ('#' + ls.id)))
        );
      }
      lookupSocketSelect.value = String(state.lookupSocketId);
    }

    var focusSocketBtn = el('button', 'tj-btn', {
      type: 'button',
      'data-tj-focus-socket': '',
      disabled: sockets.length === 0
    }, '定位孔位');
    socketRow.appendChild(lookupSocketSelect);
    socketRow.appendChild(focusSocketBtn);
    socketField.appendChild(socketRow);
    lookupForm.appendChild(socketField);

    // Seed input + Submit button
    var seedField = el('div', 'tj-field');
    var seedLabelRow = el('div', 'tj-label-row');
    seedLabelRow.appendChild(el('label', 'tj-label', { for: instId + '-seed' }, '珠宝种子编号'));
    var seedRangeHint = el('span', 'tj-hint', { id: instId + '-seed-hint' });
    seedLabelRow.appendChild(seedRangeHint);
    seedField.appendChild(seedLabelRow);

    var seedRow = el('div', 'tj-row');
    var seedInput = el('input', 'tj-input', {
      id: instId + '-seed',
      type: 'number',
      inputmode: 'numeric',
      step: '1',
      'aria-describedby': instId + '-seed-hint',
      'data-tj-lookup-seed': '',
      disabled: sockets.length === 0
    });
    var lookupSubmitBtn = el('button', 'tj-btn tj-btn-primary', {
      type: 'submit',
      'data-tj-lookup-submit': '',
      disabled: sockets.length === 0
    }, '查询');
    seedRow.appendChild(seedInput);
    seedRow.appendChild(lookupSubmitBtn);
    seedField.appendChild(seedRow);
    lookupForm.appendChild(seedField);

    panelLookup.appendChild(lookupForm);

    var lookupError = el('div', 'tj-error', { role: 'alert', hidden: '' });
    panelLookup.appendChild(lookupError);

    var lookupStatusBar = el('div', 'tj-status-bar', { hidden: '' });
    var lookupSummary = el('span', null, { role: 'status', 'aria-live': 'polite' });
    var onlyAllocLabel = el('label', 'tj-filter-check');
    var onlyAllocCheckbox = el('input', null, { type: 'checkbox' });
    onlyAllocLabel.appendChild(onlyAllocCheckbox);
    onlyAllocLabel.appendChild(el('span', null, null, '仅看已点'));
    lookupStatusBar.appendChild(lookupSummary);
    lookupStatusBar.appendChild(onlyAllocLabel);
    panelLookup.appendChild(lookupStatusBar);

    var lookupResultBox = el('div', null, { 'data-tj-lookup-results': '' });
    panelLookup.appendChild(lookupResultBox);

    container.appendChild(panelLookup);

    // ========================
    // Panel 2: Reverse Search
    // ========================
    var panelSearch = el('div', 'tj-panel', {
      role: 'tabpanel',
      id: instId + '-panel-search',
      'aria-labelledby': instId + '-tab-search',
      hidden: ''
    });

    // Search socket scope
    var searchSocketField = el('div', 'tj-field');
    var searchSocketLabelRow = el('div', 'tj-label-row');
    searchSocketLabelRow.appendChild(el('label', 'tj-label', { for: instId + '-search-socket' }, '反查范围'));
    searchSocketField.appendChild(searchSocketLabelRow);

    var searchSocketSelect = el('select', 'tj-select', {
      id: instId + '-search-socket',
      'aria-label': '选择反查孔位范围',
      'data-tj-search-socket': '',
      disabled: sockets.length === 0
    });
    if (sockets.length === 0) {
      searchSocketSelect.appendChild(el('option', null, { value: '0' }, '暂无可用孔位'));
    } else {
      searchSocketSelect.appendChild(
        el('option', null, { value: '0' }, '全部孔位（共 ' + sockets.length + ' 孔）')
      );
      for (var ssi = 0; ssi < sockets.length; ssi++) {
        var ss = sockets[ssi];
        searchSocketSelect.appendChild(
          el('option', null, { value: String(ss.id) }, '仅 ' + String(ss.code != null ? ss.code : ('#' + ss.id)))
        );
      }
      searchSocketSelect.value = '0';
    }
    searchSocketField.appendChild(searchSocketSelect);
    panelSearch.appendChild(searchSocketField);

    // Target picker
    var targetField = el('div', 'tj-field');
    var targetLabelRow = el('div', 'tj-label-row');
    targetLabelRow.appendChild(el('label', 'tj-label', { for: instId + '-picker' }, '目标基础大点'));
    var targetCounter = el('span', 'tj-hint', { 'data-tj-target-count': '' }, '已选 0 / 3（不同目标）');
    targetLabelRow.appendChild(targetCounter);
    targetField.appendChild(targetLabelRow);

    var pickerWrap = el('div', 'tj-picker');
    var pickerInput = el('input', 'tj-input', {
      id: instId + '-picker',
      type: 'text',
      autocomplete: 'off',
      role: 'combobox',
      'aria-expanded': 'false',
      'aria-autocomplete': 'list',
      'aria-controls': instId + '-picker-list',
      placeholder: '搜索并添加目标大点（最多 3 条）'
    });
    var pickerList = el('div', 'tj-picker-list', {
      id: instId + '-picker-list',
      role: 'listbox',
      'aria-label': '可选目标大点列表',
      hidden: ''
    });
    pickerWrap.appendChild(pickerInput);
    pickerWrap.appendChild(pickerList);
    targetField.appendChild(pickerWrap);

    var selectedTargetsList = el('ul', 'tj-targets', {
      'aria-label': '已选目标列表',
      'data-tj-targets': ''
    });
    targetField.appendChild(selectedTargetsList);
    panelSearch.appendChild(targetField);

    // Search action buttons
    var actionRow = el('div', 'tj-actions');
    var searchStartBtn = el('button', 'tj-btn tj-btn-primary tj-btn-full', {
      type: 'button',
      'data-tj-search-start': '',
      disabled: true
    }, '开始反查');
    var searchCancelBtn = el('button', 'tj-btn tj-btn-danger', {
      type: 'button',
      'data-tj-search-cancel': '',
      hidden: ''
    }, '取消');
    actionRow.appendChild(searchStartBtn);
    actionRow.appendChild(searchCancelBtn);
    panelSearch.appendChild(actionRow);

    // Progress bar
    var progressWrap = el('div', 'tj-progress-wrap', { hidden: '' });
    var progressHead = el('div', 'tj-progress-head');
    var progressLabel = el('span', null, null, '反查进度');
    var progressPct = el('span', null, { 'data-tj-progress-text': '' }, '0%');
    progressHead.appendChild(progressLabel);
    progressHead.appendChild(progressPct);
    var progressTrack = el('div', 'tj-progress-track', {
      role: 'progressbar',
      'aria-label': '反查进度',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': '0'
    });
    var progressFill = el('div', 'tj-progress-fill');
    progressTrack.appendChild(progressFill);
    progressWrap.appendChild(progressHead);
    progressWrap.appendChild(progressTrack);
    panelSearch.appendChild(progressWrap);

    var searchError = el('div', 'tj-error', { role: 'alert', hidden: '' });
    panelSearch.appendChild(searchError);

    var searchStatusBar = el('div', 'tj-status-bar', { hidden: '' });
    var searchSummary = el('span', null, { role: 'status', 'aria-live': 'polite' });
    searchStatusBar.appendChild(searchSummary);
    panelSearch.appendChild(searchStatusBar);

    var searchResultBox = el('div', null, { 'data-tj-search-results': '' });
    panelSearch.appendChild(searchResultBox);

    container.appendChild(panelSearch);
    root.appendChild(container);

    // ========================
    // Helpers & Rendering
    // ========================
    function showError(boxEl, msg) {
      if (!msg) {
        boxEl.textContent = '';
        boxEl.hidden = true;
      } else {
        boxEl.textContent = String(msg);
        boxEl.hidden = false;
      }
    }

    function updateJewelUI() {
      var meta = JEWEL_TYPES[state.type];
      rangeBadge.textContent = meta.minSeed + '–' + meta.maxSeed;
      seedRangeHint.textContent = '范围 ' + meta.minSeed + '–' + meta.maxSeed;
      seedInput.min = String(meta.minSeed);
      seedInput.max = String(meta.maxSeed);
      seedInput.placeholder = '输入 ' + meta.minSeed + '–' + meta.maxSeed + ' 之间的整数';
      for (var i = 0; i < JEWEL_ORDER.length; i++) {
        var t = JEWEL_ORDER[i];
        jewelBtns[t].setAttribute('aria-checked', t === state.type ? 'true' : 'false');
      }
    }

    function setMode(nextMode, focusTab) {
      state.mode = nextMode === 'search' ? 'search' : 'lookup';
      var isLookup = state.mode === 'lookup';
      tabLookup.setAttribute('aria-selected', isLookup ? 'true' : 'false');
      tabLookup.setAttribute('tabindex', isLookup ? '0' : '-1');
      tabSearch.setAttribute('aria-selected', isLookup ? 'false' : 'true');
      tabSearch.setAttribute('tabindex', isLookup ? '-1' : '0');
      panelLookup.hidden = !isLookup;
      panelSearch.hidden = isLookup;
      if (isLookup) {
        if (state.searching) cancelActiveSearch();
        closePicker();
      }
      if (focusTab) {
        (isLookup ? tabLookup : tabSearch).focus();
      }
    }

    function cancelActiveSearch(reasonText) {
      var hadActive = state.searching;
      state.searchToken++;
      if (state.abortController) {
        try {
          state.abortController.abort();
        } catch (_) {}
        state.abortController = null;
      }
      state.searching = false;
      searchCancelBtn.hidden = true;
      progressWrap.hidden = true;
      updateSearchStartState();
      if (hadActive && reasonText) {
        state.searchStatusText = reasonText;
        searchSummary.textContent = reasonText;
        searchStatusBar.hidden = false;
      }
    }

    function setJewelType(nextType) {
      if (!JEWEL_TYPES[nextType] || nextType === state.type) return;
      cancelActiveSearch();
      state.type = nextType;
      invalidateLookup();
      state.targets = [];
      state.pickerQuery = '';
      pickerInput.value = '';
      closePicker();
      state.lookupItems = null;
      state.lookupHighlightIds = Object.create(null);
      state.searchResults = null;
      state.searchStatusText = '';
      showError(lookupError, '');
      showError(searchError, '');
      seedInput.removeAttribute('aria-invalid');
      lookupStatusBar.hidden = true;
      clearNode(lookupResultBox);
      searchStatusBar.hidden = true;
      clearNode(searchResultBox);
      updateJewelUI();
      renderTargets();
      updateSearchStartState();
    }

    function safeFocus(socketId, nodeId) {
      if (typeof api.focus !== 'function') return;
      try {
        if (nodeId === undefined) {
          api.focus(socketId);
        } else {
          api.focus(socketId, nodeId);
        }
      } catch (_) {}
    }

    function runLookup(socketId, seedNum, highlightMap) {
      var meta = JEWEL_TYPES[state.type];
      showError(lookupError, '');
      seedInput.removeAttribute('aria-invalid');

      if (sockets.length === 0 || socketId == null || !socketMap[String(socketId)]) {
        showError(lookupError, '请先选择有效的珠宝孔位。');
        return false;
      }
      if (!Number.isSafeInteger(seedNum) || seedNum < meta.minSeed || seedNum > meta.maxSeed) {
        seedInput.setAttribute('aria-invalid', 'true');
        showError(
          lookupError,
          meta.label + '的种子必须为 ' + meta.minSeed + ' 至 ' + meta.maxSeed + ' 之间的整数。'
        );
        return false;
      }

      var result;
      try {
        result = typeof api.lookup === 'function' ? api.lookup(state.type, seedNum, socketId) : [];
      } catch (err) {
        showError(lookupError, '查询失败：' + (err && err.message ? err.message : '未知错误'));
        return false;
      }

      state.lookupSocketId = socketId;
      state.lookupSeed = String(seedNum);
      state.lookupItems = Array.isArray(result) ? result : [];
      state.lookupHighlightIds = highlightMap || Object.create(null);
      renderLookupResults();
      api.preview?.(socketId, seedNum, state.lookupItems);
      return true;
    }

    function renderLookupResults() {
      clearNode(lookupResultBox);
      if (state.lookupItems === null) {
        lookupStatusBar.hidden = true;
        return;
      }

      var allItems = state.lookupItems;
      var allocCount = 0;
      for (var i = 0; i < allItems.length; i++) {
        if (allItems[i] && allItems[i].allocated) allocCount++;
      }

      var socketCode = socketMap[String(state.lookupSocketId)] || ('#' + state.lookupSocketId);
      lookupSummary.textContent =
        socketCode + ' · 种子 ' + state.lookupSeed + ' · 共 ' + allItems.length + ' 个替换（已点 ' + allocCount + '）';
      lookupStatusBar.hidden = false;

      var visible = state.lookupOnlyAllocated
        ? allItems.filter(function (it) { return it && it.allocated; })
        : allItems;

      if (visible.length === 0) {
        lookupResultBox.appendChild(
          el(
            'div',
            'tj-empty',
            null,
            allItems.length === 0
              ? '该孔位范围内无可替换的基础大点。'
              : '当前条件下无已点亮的基础大点，可取消“仅看已点”。'
          )
        );
        return;
      }

      var ul = el('ul', 'tj-list', { 'aria-label': '单孔替换结果列表' });
      var frag = document.createDocumentFragment();

      for (var j = 0; j < visible.length; j++) {
        (function (item) {
          if (!item) return;
          var isAlloc = Boolean(item.allocated);
          var isMatched = item.id != null && Boolean(state.lookupHighlightIds[String(item.id)]);
          var cardClass = 'tj-card' + (isAlloc ? ' tj-card-allocated' : '') + (isMatched ? ' tj-card-matched' : '');
          var li = el('li', cardClass, {
            'data-tj-node-id': item.nodeId != null ? String(item.nodeId) : ''
          });

          var head = el('div', 'tj-card-head');
          var names = el('div', 'tj-card-names');
          names.appendChild(el('span', 'tj-orig-name', null, item.original != null ? item.original : '未知天赋'));
          names.appendChild(el('span', 'tj-arrow', { 'aria-hidden': 'true' }, '→'));
          names.appendChild(el('span', 'tj-new-name', null, item.name != null ? item.name : (item.id != null ? item.id : '未知替换')));

          if (isAlloc || isMatched) {
            var tags = el('span', 'tj-card-tags');
            if (isAlloc) tags.appendChild(el('span', 'tj-tag tj-tag-alloc', null, '已点'));
            if (isMatched) tags.appendChild(el('span', 'tj-tag tj-tag-match', null, '命中目标'));
            names.appendChild(tags);
          }

          var locateBtn = el('button', 'tj-btn tj-btn-sm', {
            type: 'button',
            'data-tj-focus-node': item.nodeId != null ? String(item.nodeId) : '',
            'aria-label': '定位到 ' + String(item.original != null ? item.original : '该天赋')
          }, '定位');
          locateBtn.addEventListener('click', function () {
            safeFocus(state.lookupSocketId, item.nodeId);
          });

          head.appendChild(names);
          head.appendChild(locateBtn);
          li.appendChild(head);

          if (item.text != null && String(item.text).trim() !== '') {
            li.appendChild(el('p', 'tj-card-desc', null, String(item.text)));
          }

          frag.appendChild(li);
        })(visible[j]);
      }

      ul.appendChild(frag);
      lookupResultBox.appendChild(ul);
    }

    // ========================
    // Target Picker & Targets
    // ========================
    function hasTarget(idStr) {
      for (var i = 0; i < state.targets.length; i++) {
        if (state.targets[i].id === idStr) return true;
      }
      return false;
    }

    function openPicker() {
      if (state.targets.length >= MAX_TARGETS) {
        closePicker();
        return;
      }
      state.pickerOpen = true;
      pickerInput.setAttribute('aria-expanded', 'true');
      pickerList.hidden = false;
      renderPickerOptions();
    }

    function closePicker() {
      state.pickerOpen = false;
      state.pickerActiveIdx = -1;
      pickerInput.setAttribute('aria-expanded', 'false');
      pickerList.hidden = true;
    }

    function getFilteredPool() {
      var pool = getPool(state.type);
      var q = normalizeSearchText(state.pickerQuery).trim();
      if (!q) return pool;
      var parts = q.split(/\s+/);
      var out = [];
      for (var i = 0; i < pool.length; i++) {
        var entry = pool[i];
        var ok = true;
        for (var p = 0; p < parts.length; p++) {
          if (entry._search.indexOf(parts[p]) === -1) {
            ok = false;
            break;
          }
        }
        if (ok) out.push(entry);
      }
      return out;
    }

    function renderPickerOptions() {
      clearNode(pickerList);
      if (!state.pickerOpen) return;

      var matched = getFilteredPool();
      if (matched.length === 0) {
        pickerList.appendChild(el('div', 'tj-picker-note', null, '未匹配到可选大点'));
        state.pickerActiveIdx = -1;
        return;
      }

      var limit = Math.min(matched.length, MAX_PICKER_RENDER);
      var frag = document.createDocumentFragment();
      var atMax = state.targets.length >= MAX_TARGETS;

      for (var i = 0; i < limit; i++) {
        (function (entry, idx) {
          var selected = hasTarget(entry.id);
          var disabled = selected || atMax;
          var cls = 'tj-picker-opt' + (idx === state.pickerActiveIdx ? ' tj-picker-active' : '');
          var btn = el('button', cls, {
            type: 'button',
            role: 'option',
            'aria-selected': selected ? 'true' : 'false',
            'aria-disabled': disabled ? 'true' : 'false',
            'data-tj-pool-id': entry.id,
            disabled: disabled
          });

          var top = el('div', 'tj-picker-opt-top');
          top.appendChild(el('span', null, null, entry.name));
          if (selected) {
            top.appendChild(el('span', 'tj-tag tj-tag-match', null, '已选'));
          }
          btn.appendChild(top);

          if (entry.text) {
            btn.appendChild(el('div', 'tj-picker-opt-desc', null, entry.text.replace(/\s+/g, ' ')));
          }

          btn.addEventListener('click', function () {
            addTarget(entry.id);
          });
          frag.appendChild(btn);
        })(matched[i], i);
      }

      if (matched.length > limit) {
        frag.appendChild(
          el('div', 'tj-picker-note', null, '仅显示前 ' + limit + ' / 共 ' + matched.length + ' 项，请输入关键词缩小范围')
        );
      }
      pickerList.appendChild(frag);
    }

    function addTarget(idStr) {
      if (state.targets.length >= MAX_TARGETS) return;
      if (hasTarget(idStr)) return;
      var poolMap = getPoolMap(state.type);
      if (!poolMap[idStr]) return;

      invalidateSearch();
      state.targets.push({ id: idStr, min: 1 });
      state.pickerQuery = '';
      pickerInput.value = '';
      state.pickerActiveIdx = -1;
      showError(searchError, '');
      renderTargets();
      updateSearchStartState();

      if (state.targets.length >= MAX_TARGETS) {
        closePicker();
      } else if (state.pickerOpen) {
        renderPickerOptions();
      }
    }

    function invalidateSearch() {
      cancelActiveSearch();
      clearNode(searchResultBox);
      searchStatusBar.hidden = true;
    }
    function removeTarget(idStr) {
      invalidateSearch();
      state.targets = state.targets.filter(function (t) { return t.id !== idStr; });
      renderTargets();
      updateSearchStartState();
      if (state.pickerOpen) {
        renderPickerOptions();
      }
    }

    function updateTargetMin(idStr, nextMin) {
      var clamped = clamp(Math.floor(nextMin), 1, 99);
      for (var i = 0; i < state.targets.length; i++) {
        if (state.targets[i].id === idStr) {
          if (state.targets[i].min !== clamped) invalidateSearch();
          state.targets[i].min = clamped;
          break;
        }
      }
    }

    function renderTargets() {
      clearNode(selectedTargetsList);
      var count = state.targets.length;
      targetCounter.textContent = '已选 ' + count + ' / ' + MAX_TARGETS + '（不同目标）';

      var atMax = count >= MAX_TARGETS;
      pickerInput.disabled = atMax;
      pickerInput.placeholder = atMax
        ? '已达上限（最多 3 条不同目标）'
        : '搜索并添加目标大点（最多 3 条）';

      if (count === 0) return;

      var poolMap = getPoolMap(state.type);
      var frag = document.createDocumentFragment();

      for (var i = 0; i < count; i++) {
        (function (target) {
          var meta = poolMap[target.id] || { id: target.id, name: target.id, text: '' };
          var li = el('li', 'tj-target-row', { 'data-tj-target-id': target.id });

          var info = el('div', 'tj-target-info');
          info.appendChild(el('div', 'tj-target-name', { title: meta.name }, meta.name));
          if (meta.text) {
            info.appendChild(el('div', 'tj-target-desc', { title: meta.text }, meta.text.replace(/\s+/g, ' ')));
          }

          var ctrl = el('div', 'tj-target-ctrl');
          var decBtn = el('button', 'tj-qty-btn', {
            type: 'button',
            'aria-label': '减少 ' + meta.name + ' 数量',
            disabled: target.min <= 1
          }, '−');
          var qtyInput = el('input', 'tj-qty-input', {
            type: 'number',
            inputmode: 'numeric',
            min: '1',
            max: '99',
            step: '1',
            value: String(target.min),
            'aria-label': meta.name + ' 至少数量'
          });
          var incBtn = el('button', 'tj-qty-btn', {
            type: 'button',
            'aria-label': '增加 ' + meta.name + ' 数量',
            disabled: target.min >= 99
          }, '+');
          var rmBtn = el('button', 'tj-rm-btn', {
            type: 'button',
            'aria-label': '移除目标 ' + meta.name
          }, '×');

          function syncQty(val) {
            updateTargetMin(target.id, val);
            qtyInput.value = String(target.min);
            decBtn.disabled = target.min <= 1;
            incBtn.disabled = target.min >= 99;
          }

          decBtn.addEventListener('click', function () {
            syncQty(target.min - 1);
          });
          incBtn.addEventListener('click', function () {
            syncQty(target.min + 1);
          });
          qtyInput.addEventListener('change', function () {
            var n = parsePositiveInt(qtyInput.value);
            syncQty(Number.isNaN(n) ? 1 : n);
          });
          rmBtn.addEventListener('click', function () {
            removeTarget(target.id);
          });

          ctrl.appendChild(decBtn);
          ctrl.appendChild(qtyInput);
          ctrl.appendChild(incBtn);
          ctrl.appendChild(rmBtn);

          li.appendChild(info);
          li.appendChild(ctrl);
          frag.appendChild(li);
        })(state.targets[i]);
      }

      selectedTargetsList.appendChild(frag);
    }

    function updateSearchStartState() {
      searchStartBtn.disabled = sockets.length === 0 || state.targets.length === 0;
      searchStartBtn.textContent = state.searching ? '重新反查' : '开始反查';
    }

    function updateProgress(val) {
      var ratio = Number(val);
      if (!Number.isFinite(ratio)) ratio = 0;
      ratio = clamp(ratio, 0, 1);
      var pct = Math.round(ratio * 100);
      progressTrack.setAttribute('aria-valuenow', String(pct));
      progressFill.style.width = pct + '%';
      progressPct.textContent = pct + '%';
    }

    function formatHits(hits, poolMap) {
      var pills = [];
      if (typeof hits === 'number' && Number.isFinite(hits)) {
        pills.push('命中 ' + hits);
      } else if (Array.isArray(hits)) {
        if (hits.length === 0) {
          pills.push('命中 0');
        } else {
          for (var i = 0; i < hits.length; i++) {
            var h = hits[i];
            if (h && typeof h === 'object') {
              var lbl = h.name != null
                ? String(h.name)
                : (h.id != null && poolMap[String(h.id)] ? poolMap[String(h.id)].name : String(h.id != null ? h.id : '目标'));
              var cnt = h.count != null ? h.count : (h.hits != null ? h.hits : '');
              pills.push(cnt !== '' ? (lbl + ' ×' + cnt) : lbl);
            } else if (typeof h === 'string') {
              pills.push(poolMap[h] ? poolMap[h].name : h);
            } else if (h != null) {
              pills.push(String(h));
            }
          }
        }
      } else if (hits && typeof hits === 'object') {
        var keys = Object.keys(hits);
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          var label = poolMap[key] ? poolMap[key].name : key;
          pills.push(label + ' ×' + hits[key]);
        }
      } else if (hits != null && String(hits).trim() !== '') {
        pills.push(String(hits));
      }
      return pills;
    }

    function renderSearchResults(results, targetSnapshot) {
      clearNode(searchResultBox);
      if (results === null) {
        return;
      }

      if (results.length === 0) {
        searchSummary.textContent = '没有符合条件的种子';
        searchStatusBar.hidden = false;
        searchResultBox.appendChild(
          el('div', 'tj-empty', null, '未找到满足条件的种子，可尝试降低数量要求或切换全部孔位。')
        );
        return;
      }

      searchSummary.textContent = '显示 ' + results.length + ' 条结果（点击任意项回填单查）';
      searchStatusBar.hidden = false;

      var poolMap = getPoolMap(state.type);
      var highlightMap = Object.create(null);
      for (var ti = 0; ti < targetSnapshot.length; ti++) {
        highlightMap[targetSnapshot[ti].id] = true;
      }

      var ul = el('ul', 'tj-list', { 'aria-label': '反查结果列表' });
      var frag = document.createDocumentFragment();

      for (var i = 0; i < results.length; i++) {
        (function (row) {
          if (!row) return;
          var socketId = row.socketId;
          var seedVal = row.seed;
          var socketCode = socketMap[String(socketId)] || ('#' + socketId);
          var li = el('li', 'tj-result-item', {
            'data-tj-result-socket': String(socketId),
            'data-tj-result-seed': String(seedVal)
          });

          var mainBtn = el('button', 'tj-result-main', {
            type: 'button',
            'aria-label': '回填单查：孔位 ' + socketCode + '，种子 ' + seedVal
          });

          var top = el('div', 'tj-result-top');
          top.appendChild(el('span', 'tj-result-socket', null, socketCode));
          top.appendChild(el('span', 'tj-result-seed', null, '种子 ' + seedVal));
          mainBtn.appendChild(top);

          var hitPills = formatHits(row.hits, poolMap);
          if (hitPills.length > 0) {
            var hitsWrap = el('div', 'tj-result-hits');
            for (var hp = 0; hp < hitPills.length; hp++) {
              hitsWrap.appendChild(el('span', 'tj-hit-pill', null, hitPills[hp]));
            }
            mainBtn.appendChild(hitsWrap);
          }

          mainBtn.addEventListener('click', function () {
            backfillToLookup(socketId, seedVal, highlightMap);
          });

          var side = el('div', 'tj-result-side');
          var locBtn = el('button', 'tj-btn tj-btn-sm', {
            type: 'button',
            'aria-label': '定位孔位 ' + socketCode
          }, '定位');
          locBtn.addEventListener('click', function () {
            safeFocus(socketId);
          });
          side.appendChild(locBtn);

          li.appendChild(mainBtn);
          li.appendChild(side);
          frag.appendChild(li);
        })(results[i]);
      }

      ul.appendChild(frag);
      searchResultBox.appendChild(ul);
    }

    function backfillToLookup(socketId, seedVal, highlightMap) {
      for (var i = 0; i < sockets.length; i++) {
        if (String(sockets[i].id) === String(socketId)) {
          state.lookupSocketId = sockets[i].id;
          lookupSocketSelect.value = String(sockets[i].id);
          break;
        }
      }
      var seedNum = parsePositiveInt(seedVal);
      seedInput.value = Number.isNaN(seedNum) ? String(seedVal) : String(seedNum);
      setMode('lookup', false);
      runLookup(state.lookupSocketId, seedNum, highlightMap);
      root.scrollTop = 0;
      safeFocus(state.lookupSocketId);
    }

    function startSearch() {
      showError(searchError, '');
      closePicker();

      if (sockets.length === 0) {
        showError(searchError, '暂无可用珠宝孔位，无法反查。');
        return;
      }
      if (state.targets.length === 0) {
        showError(searchError, '请至少添加 1 条目标大点。');
        return;
      }
      if (typeof api.search !== 'function') {
        showError(searchError, '当前环境未提供反查接口。');
        return;
      }

      // Abort any previous in-flight search & bump token
      if (state.abortController) {
        try {
          state.abortController.abort();
        } catch (_) {}
      }
      var myToken = ++state.searchToken;
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var signal = controller ? controller.signal : undefined;
      state.abortController = controller;
      state.searching = true;

      var targetSnapshot = state.targets.map(function (t) {
        return { id: t.id, min: clamp(Math.floor(t.min || 1), 1, 99) };
      });
      var searchType = state.type;
      var searchSocket = state.searchSocketId;

      searchCancelBtn.hidden = false;
      progressWrap.hidden = false;
      updateProgress(0);
      searchSummary.textContent = '正在反查，请稍候…';
      searchStatusBar.hidden = false;
      updateSearchStartState();

      function onProgress(ratio) {
        if (myToken !== state.searchToken) return;
        if (signal && signal.aborted) return;
        updateProgress(ratio);
      }

      var searchPromise;
      try {
        searchPromise = Promise.resolve(
          api.search(searchType, searchSocket, targetSnapshot, onProgress, signal)
        );
      } catch (syncErr) {
        searchPromise = Promise.reject(syncErr);
      }

      searchPromise.then(
        function (results) {
          if (myToken !== state.searchToken) return;
          if (signal && signal.aborted) return;
          state.searching = false;
          state.abortController = null;
          updateProgress(1);
          searchCancelBtn.hidden = true;
          updateSearchStartState();
          state.searchResults = Array.isArray(results) ? results : [];
          renderSearchResults(state.searchResults, targetSnapshot);
        },
        function (err) {
          if (myToken !== state.searchToken) return;
          state.searching = false;
          state.abortController = null;
          searchCancelBtn.hidden = true;
          progressWrap.hidden = true;
          updateSearchStartState();
          if ((signal && signal.aborted) || (err && err.name === 'AbortError')) {
            searchSummary.textContent = '已取消反查。';
            searchStatusBar.hidden = false;
            return;
          }
          searchStatusBar.hidden = true;
          showError(searchError, '反查失败：' + (err && err.message ? err.message : '未知错误'));
        }
      );
    }

    // ========================
    // Event Bindings
    // ========================
    tabLookup.addEventListener('click', function () {
      setMode('lookup', false);
    });
    tabSearch.addEventListener('click', function () {
      setMode('search', false);
    });

    tabList.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft' || ev.key === 'Home' || ev.key === 'End') {
        ev.preventDefault();
        if (ev.key === 'Home') {
          setMode('lookup', true);
        } else if (ev.key === 'End') {
          setMode('search', true);
        } else {
          setMode(state.mode === 'lookup' ? 'search' : 'lookup', true);
        }
      }
    });

    jewelGroup.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        var next = state.type === 6 ? 7 : 6;
        setJewelType(next);
        jewelBtns[next].focus();
      }
    });

    function invalidateLookup() {
      state.lookupItems = null;
      api.preview?.();
      clearNode(lookupResultBox);
      lookupStatusBar.hidden = true;
      showError(lookupError, '');
    }
    seedInput.addEventListener('input', invalidateLookup);
    lookupSocketSelect.addEventListener('change', function () {
      invalidateLookup();
      var val = lookupSocketSelect.value;
      for (var i = 0; i < sockets.length; i++) {
        if (String(sockets[i].id) === val) {
          state.lookupSocketId = sockets[i].id;
          break;
        }
      }
    });

    focusSocketBtn.addEventListener('click', function () {
      if (state.lookupSocketId != null) {
        safeFocus(state.lookupSocketId);
      }
    });

    lookupForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var seedNum = parsePositiveInt(seedInput.value);
      if (runLookup(state.lookupSocketId, seedNum, Object.create(null))) api.center?.(state.lookupSocketId);
    });

    onlyAllocCheckbox.addEventListener('change', function () {
      state.lookupOnlyAllocated = onlyAllocCheckbox.checked;
      renderLookupResults();
    });

    searchSocketSelect.addEventListener('change', function () {
      cancelActiveSearch();
      clearNode(searchResultBox);
      searchStatusBar.hidden = true;
      var val = searchSocketSelect.value;
      if (val === '0') {
        state.searchSocketId = 0;
        return;
      }
      for (var i = 0; i < sockets.length; i++) {
        if (String(sockets[i].id) === val) {
          state.searchSocketId = sockets[i].id;
          return;
        }
      }
      state.searchSocketId = 0;
    });

    pickerInput.addEventListener('focus', function () {
      openPicker();
    });

    pickerInput.addEventListener('click', function () {
      if (!state.pickerOpen) openPicker();
    });

    pickerInput.addEventListener('input', function () {
      state.pickerQuery = pickerInput.value;
      state.pickerActiveIdx = -1;
      openPicker();
    });

    pickerInput.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        closePicker();
        return;
      }
      if (!state.pickerOpen && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
        ev.preventDefault();
        openPicker();
        return;
      }
      if (!state.pickerOpen) return;

      var opts = pickerList.querySelectorAll('.tj-picker-opt:not(:disabled)');
      if (opts.length === 0) return;

      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        state.pickerActiveIdx = (state.pickerActiveIdx + 1) % opts.length;
        syncPickerActive(opts);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        state.pickerActiveIdx = state.pickerActiveIdx <= 0 ? opts.length - 1 : state.pickerActiveIdx - 1;
        syncPickerActive(opts);
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        var targetOpt = state.pickerActiveIdx >= 0 ? opts[state.pickerActiveIdx] : opts[0];
        if (targetOpt) {
          var poolId = targetOpt.getAttribute('data-tj-pool-id');
          if (poolId) addTarget(poolId);
        }
      }
    });

    function syncPickerActive(opts) {
      for (var i = 0; i < opts.length; i++) {
        if (i === state.pickerActiveIdx) {
          opts[i].classList.add('tj-picker-active');
          if (typeof opts[i].scrollIntoView === 'function') {
            opts[i].scrollIntoView({ block: 'nearest' });
          }
        } else {
          opts[i].classList.remove('tj-picker-active');
        }
      }
    }

    searchStartBtn.addEventListener('click', function () {
      startSearch();
    });

    searchCancelBtn.addEventListener('click', function () {
      cancelActiveSearch('已取消反查。');
    });

    function handleOutsideClick(ev) {
      if (!state.pickerOpen) return;
      if (!pickerWrap.contains(ev.target)) {
        closePicker();
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);

    function unmount() {
      cancelActiveSearch();
      document.removeEventListener('mousedown', handleOutsideClick);
      clearNode(root);
    }

    if (ROOT_CLEANUPS) {
      ROOT_CLEANUPS.set(root, unmount);
    }

    // Initial render
    updateJewelUI();
    renderTargets();
    updateSearchStartState();

    return {
      unmount: unmount,
      cancel: cancelActiveSearch,
      refresh: function () {
        if (state.lookupItems) runLookup(state.lookupSocketId, Number(state.lookupSeed), state.lookupHighlightIds);
      }
    };
  }

  global.mountTimeless = mountTimeless;
})(typeof window !== 'undefined' ? window : globalThis);
