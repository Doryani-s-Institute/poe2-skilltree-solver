(function () {
  'use strict';

  const TYPES = {
    6: { name: '英雄悲劇', min: 100, max: 8000, leaders: ['Vorana', 'Medved', 'Olroth'] },
    7: { name: '不朽恨意', min: 79, max: 30977, leaders: ['Amanamu', 'Kulemak', 'Kurgal', 'Tecrod', 'Ulaman'] },
  };
  const SORTS = [
    ['hits', '离线反查'],
    ['dps', 'DPS 收益'],
    ['ehp', 'EHP 收益'],
  ];
  const STYLE_ID = 'jr-style';
  const CSS = `
.jr-root,.jr-root *{box-sizing:border-box}
.jr-root{width:100%;max-width:360px;min-width:0;color:#efe4cf;background:#14100d;font:12px/1.42 "Microsoft YaHei","PingFang SC",system-ui,sans-serif;padding:8px;overflow:visible}
.jr-root .jr-head{display:flex;align-items:center;justify-content:space-between;gap:6px;padding-bottom:6px;margin-bottom:8px;border-bottom:1px solid #3c2e1e}
.jr-root .jr-title{font-size:13px;font-weight:700;color:#e4be6e;letter-spacing:.3px;margin:0}
.jr-root .jr-badge{font-size:10px;padding:1px 6px;border-radius:9px;background:#261d14;border:1px solid #594326;color:#caa45b;white-space:nowrap}
.jr-root .jr-sec{background:#1c1510;border:1px solid #35281b;border-radius:6px;padding:7px;margin-bottom:7px;min-width:0}
.jr-root .jr-grid2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
.jr-root .jr-field{display:flex;flex-direction:column;gap:3px;min-width:0}
.jr-root .jr-field+.jr-field,.jr-root .jr-rowgap{margin-top:6px}
.jr-root label,.jr-root .jr-lbl{font-size:11px;color:#bfa988;font-weight:600}
.jr-root input,.jr-root select,.jr-root textarea{width:100%;min-width:0;background:#100c09;color:#f3e8d4;border:1px solid #423322;border-radius:4px;padding:5px 6px;font:inherit;min-height:30px}
.jr-root textarea{min-height:66px;resize:vertical;font-family:Consolas,monospace;font-size:11px;line-height:1.35}
.jr-root input:focus-visible,.jr-root select:focus-visible,.jr-root textarea:focus-visible,.jr-root button:focus-visible{outline:2px solid #dfa949;outline-offset:1px}
.jr-root input:disabled,.jr-root select:disabled,.jr-root button:disabled{opacity:.48;cursor:not-allowed}
.jr-root .jr-desc{font-size:11px;color:#c9b492;background:#130e0a;border:1px dashed #3b2d1e;border-radius:4px;padding:4px 6px;margin-top:4px;overflow-wrap:anywhere}
.jr-root .jr-ov-row{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:5px;margin-top:5px}
.jr-root .jr-seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.jr-root .jr-seg button{background:#120d0a;color:#c8b28f;border:1px solid #433423;border-radius:4px;padding:6px 4px;font:600 11px/1.2 inherit;cursor:pointer;min-height:32px}
.jr-root .jr-seg button[aria-checked="true"]{background:linear-gradient(180deg,#59401a,#3a2911);color:#fbe7b8;border-color:#c69742}
.jr-root .jr-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:5px}
.jr-root .jr-btn{border-radius:4px;padding:6px 10px;font:600 12px/1.2 inherit;cursor:pointer;min-height:34px;border:1px solid #6b5024;background:#261c13;color:#ecd7ad}
.jr-root .jr-btn-sm{min-height:28px;padding:4px 8px;font-size:11px}
.jr-root .jr-btn-pri{flex:1;background:linear-gradient(180deg,#9c7228,#6b4b16);border-color:#c89a44;color:#fff7e4}
.jr-root .jr-btn-pri:hover:not(:disabled){filter:brightness(1.08)}
.jr-root .jr-btn-dan{border-color:#7d3b33;background:#321714;color:#f5bdb6}
.jr-root .jr-actions{display:flex;gap:6px;margin-top:6px}
.jr-root .jr-note{font-size:11px;color:#b7a283;margin-top:5px;line-height:1.38;overflow-wrap:anywhere}
.jr-root .jr-warn{font-size:11px;color:#f6d28b;background:#2c1f0e;border:1px solid #8a6224;border-radius:4px;padding:5px 7px;margin-bottom:6px;overflow-wrap:anywhere}
.jr-root .jr-err{font-size:11px;color:#ffb8b0;background:#311412;border:1px solid #873a32;border-radius:4px;padding:5px 7px;margin-top:6px;overflow-wrap:anywhere}
.jr-root .jr-status{font-size:11px;color:#d6bc8b;margin-top:5px;min-height:16px;overflow-wrap:anywhere}
.jr-root .jr-base{background:#15100c;border:1px solid #493823;border-radius:4px;padding:6px;margin-bottom:6px;font-size:11px;overflow-wrap:anywhere}
.jr-root .jr-base-t{color:#e2bb6a;font-weight:700;margin-bottom:2px}
.jr-root .jr-summary{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:#cbb591;margin-bottom:5px}
.jr-root .jr-rows{display:flex;flex-direction:column;gap:5px}
.jr-root .jr-row{width:100%;text-align:left;background:#19120d;border:1px solid #3c2e1f;border-radius:5px;padding:6px 7px;color:#efe4cf;font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:3px;min-width:0}
.jr-root .jr-row:hover{border-color:#9e7733;background:#221912}
.jr-root .jr-row.jr-active{border-color:#dfa949;background:#291e13;box-shadow:inset 2px 0 0 #dfa949}
.jr-root .jr-rtop{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
.jr-root .jr-seed{font-weight:700;color:#f2cb79}
.jr-root .jr-meta{font-size:11px;color:#cbb591}
.jr-root .jr-land{font-size:11px;color:#d8c4a3;overflow-wrap:anywhere}
.jr-root .jr-metrics{display:flex;flex-direction:column;gap:2px;font-size:11px;overflow-wrap:anywhere}
.jr-root .jr-pos{color:#7fd48b}
.jr-root .jr-neg{color:#ef7e76}
.jr-root .jr-flat{color:#c9b492}
.jr-root .jr-hidden{display:none!important}
`;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function el(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') node.className = v;
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, String(v));
      }
    }
    if (text != null) node.textContent = String(text);
    return node;
  }

  function setOptions(sel, items, selectedVal) {
    sel.replaceChildren();
    let hasSel = false;
    for (const it of items) {
      const opt = el('option', { value: it.value, disabled: !!it.disabled, title: it.title || null }, it.label);
      if (String(it.value) === String(selectedVal)) hasSel = true;
      sel.appendChild(opt);
    }
    sel.value = hasSel ? String(selectedVal) : (items[0] ? String(items[0].value) : '');
  }

  function fmtNum(n) {
    const abs = Math.abs(n);
    const v = (abs >= 100 || Number.isInteger(n)) ? Math.round(n) : Number(n.toFixed(1));
    return (v === 0 ? 0 : v).toLocaleString('en-US');
  }

  function fmtMetric(label, val, base) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return null;
    const vText = fmtNum(val);
    if (typeof base !== 'number' || !Number.isFinite(base)) {
      return { text: `${label} ${vText}`, cls: 'jr-flat' };
    }
    const diff = val - base;
    const sign = diff > 0 ? '+' : '';
    const cls = diff > 0 ? 'jr-pos' : diff < 0 ? 'jr-neg' : 'jr-flat';
    const dText = sign + fmtNum(diff);
    if (base > 0) {
      const pct = (diff / base) * 100;
      const pVal = Math.abs(pct) < 0.05 ? '0.0' : pct.toFixed(1);
      const pText = (pct >= 0.05 ? '+' : '') + pVal + '%';
      return { text: `${label} ${vText} (${dText}, ${pText})`, cls };
    }
    return { text: `${label} ${vText} (${dText}, 基准0)`, cls };
  }

  window.mountJewelRank = function mountJewelRank(root, api) {
    if (!root) throw new TypeError('mountJewelRank requires a root element');
    if (typeof root.__jrCancel === 'function') root.__jrCancel();
    ensureStyle();

    const safeApi = api || {};
    const sockets = Array.isArray(safeApi.sockets) ? safeApi.sockets : [];
    const overrides = Array.isArray(safeApi.overrides) ? safeApi.overrides : [];
    const isLocal = Boolean(safeApi.local);
    const socketMap = new Map(sockets.map(s => [Number(s.id), String(s.code || ('#' + s.id))]));
    const getPool = t => (typeof safeApi.pool === 'function' ? (safeApi.pool(t) || []) : []);
    const getNodes = sid => (typeof safeApi.nodes === 'function' && sid ? (safeApi.nodes(sid) || []) : []);
    const uid = 'jr_' + Math.random().toString(36).slice(2, 8) + '_';

    let sortMode = 'hits';
    let runSeq = 0;
    let activeCtrl = null;
    let running = false;

    const wrap = el('div', { class: 'jr-root', 'data-jr': 'root' });
    root.replaceChildren(wrap);

    // Header
    const head = el('div', { class: 'jr-head' });
    head.append(
      el('h2', { class: 'jr-title' }, '亵渎反查与收益'),
      el('span', { class: 'jr-badge' }, safeApi.wasm ? '浏览器 WASM' : isLocal ? '本机模式' : '仅离线反查')
    );
    wrap.appendChild(head);

    // Local engine missing banner
    const localNotice = el(
      'div',
      { class: isLocal ? 'jr-warn jr-hidden' : 'jr-warn', 'data-jr': 'local-notice', role: 'status' },
      '此页面支持离线亵渎反查。计算角色 DPS / EHP 请打开本机桌面版。'
    );
    wrap.appendChild(localNotice);

    const form = el('form', { class: 'jr-form', 'data-jr': 'form', novalidate: true });
    wrap.appendChild(form);

    // Section 1: Basic jewel settings
    const sec1 = el('div', { class: 'jr-sec' });
    const g1 = el('div', { class: 'jr-grid2' });

    const fType = el('div', { class: 'jr-field' });
    const selType = el('select', { id: uid + 'type', 'data-jr': 'type' });
    fType.append(el('label', { for: selType.id }, '珠宝类型'), selType);

    const fLeader = el('div', { class: 'jr-field' });
    const selLeader = el('select', { id: uid + 'leader', 'data-jr': 'leader' });
    fLeader.append(el('label', { for: selLeader.id }, '领袖'), selLeader);
    g1.append(fType, fLeader);

    const fSocket = el('div', { class: 'jr-field jr-rowgap' });
    const selSocket = el('select', { id: uid + 'socket', 'data-jr': 'socket' });
    fSocket.append(el('label', { for: selSocket.id }, '天赋孔位'), selSocket);

    const gSeed = el('div', { class: 'jr-grid2 jr-rowgap' });
    const fMin = el('div', { class: 'jr-field' });
    const inpMin = el('input', { id: uid + 'min', type: 'number', inputmode: 'numeric', 'data-jr': 'min' });
    fMin.append(el('label', { for: inpMin.id }, '最小种子'), inpMin);

    const fMax = el('div', { class: 'jr-field' });
    const inpMax = el('input', { id: uid + 'max', type: 'number', inputmode: 'numeric', 'data-jr': 'max' });
    fMax.append(el('label', { for: inpMax.id }, '最大种子'), inpMax);
    gSeed.append(fMin, fMax);

    sec1.append(g1, fSocket, gSeed);
    form.appendChild(sec1);

    // Section 2: Normal target notable
    const sec2 = el('div', { class: 'jr-sec' });
    const fSearch = el('div', { class: 'jr-field' });
    const inpSearch = el('input', {
      id: uid + 'search',
      type: 'search',
      placeholder: '筛选普通目标大点（中文/英文）',
      'data-jr': 'target-search',
    });
    fSearch.append(el('label', { for: inpSearch.id }, '普通目标大点（可选1个）'), inpSearch);

    const gTarget = el('div', { class: 'jr-ov-row' });
    const selTarget = el('select', { id: uid + 'target', 'aria-label': '普通目标大点', 'data-jr': 'target' });
    const inpCount = el('input', {
      id: uid + 'count',
      type: 'number',
      min: '1',
      max: '99',
      value: '1',
      inputmode: 'numeric',
      'aria-label': '最少命中数',
      title: '最少命中数',
      'data-jr': 'count',
    });
    gTarget.append(selTarget, inpCount);
    const targetDesc = el('div', { class: 'jr-desc jr-hidden', 'data-jr': 'target-desc' });
    sec2.append(fSearch, gTarget, targetDesc);
    form.appendChild(sec2);

    // Section 3: Type 7 ordered overrides & landings
    const secOv = el('div', { class: 'jr-sec jr-hidden', 'data-jr': 'overrides-box' });
    secOv.appendChild(el('div', { class: 'jr-lbl' }, '亵渎词缀与期望落点（按次序最多2条不同）'));
    const ovSels = [];
    const landSels = [];
    const ovDescs = [];
    for (let i = 0; i < 2; i++) {
      const row = el('div', { class: 'jr-ov-row' });
      const sOv = el('select', { 'aria-label': `第${i + 1}条亵渎`, 'data-jr': `ov-${i}` });
      const sLand = el('select', { 'aria-label': `第${i + 1}条落点`, 'data-jr': `land-${i}` });
      row.append(sOv, sLand);
      const d = el('div', { class: 'jr-desc jr-hidden', 'data-jr': `ov-desc-${i}` });
      secOv.append(row, d);
      ovSels.push(sOv);
      landSels.push(sLand);
      ovDescs.push(d);
    }
    const ovHint = el('div', { class: 'jr-note', 'data-jr': 'ov-hint' });
    secOv.appendChild(ovHint);
    form.appendChild(secOv);

    // Section 4: Sort mode & PoB2 build
    const secSort = el('div', { class: 'jr-sec' });
    secSort.appendChild(el('div', { class: 'jr-lbl' }, '排序与计算模式'));
    const seg = el('div', { class: 'jr-seg jr-rowgap', role: 'radiogroup', 'aria-label': '排序方式', 'data-jr': 'sort' });
    const sortBtns = new Map();
    for (const [val, label] of SORTS) {
      const b = el('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': val === sortMode ? 'true' : 'false',
        'data-jr': `sort-${val}`,
      }, label);
      b.addEventListener('click', () => setSort(val));
      seg.appendChild(b);
      sortBtns.set(val, b);
    }
    seg.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const keys = SORTS.map(s => s[0]);
      const next = (keys.indexOf(sortMode) + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length;
      setSort(keys[next]);
      sortBtns.get(keys[next]).focus();
    });
    secSort.appendChild(seg);

    const buildBox = el('div', { class: 'jr-rowgap jr-hidden', 'data-jr': 'build-box' });
    const bBar = el('div', { class: 'jr-bar' });
    const txtBuild = el('textarea', {
      id: uid + 'build',
      autocomplete: 'off', spellcheck: 'false',
      placeholder: '粘贴完整 PoB2 角色码或 XML…',
      'data-jr': 'build',
    });
    const fileInp = el('input', {
      type: 'file',
      accept: '.xml,.txt,text/plain,application/xml,text/xml',
      class: 'jr-hidden',
      'data-jr': 'build-file',
    });
    let fileSeq=0;
    function resetBuildCache() {
      if (safeApi.wasm) window.PoB2Core?.clearRankCache?.();
    }
    txtBuild.addEventListener('input',()=>{fileSeq++; resetBuildCache();});
    const btnLoad = el('button', { type: 'button', class: 'jr-btn jr-btn-sm', 'data-jr': 'build-load' }, '载入文件');
    btnLoad.addEventListener('click', () => fileInp.click());
    fileInp.addEventListener('change', () => {
      const f = fileInp.files && fileInp.files[0];
      if (!f) return;
      if (f.size>10000000) { setError('角色文件超过 10 MB'); fileInp.value=''; return; }
      const seq=++fileSeq;
      const reader = new FileReader();
      reader.onload = () => {
        if (seq!==fileSeq) return;
        invalidate();
        resetBuildCache();
        txtBuild.value = typeof reader.result === 'string' ? reader.result : '';
        setError('');
      };
      reader.onerror = () => setError('读取角色文件失败');
      reader.readAsText(f);
      fileInp.value = '';
    });
    bBar.append(el('label', { for: txtBuild.id }, '角色 PoB2 码 / XML'), btnLoad, fileInp);
    const privacy = el('div', { class: 'jr-note', 'data-jr': 'local-privacy' }, 'PoB2 本机模拟，以角色码的原装备与加点为准。只替换已点孔，已有历史珠宝时只换原孔。比较主技能 CombinedDPS 和 TotalEHP。候选只含所选领袖与亵渎。');
    buildBox.append(bBar, txtBuild, privacy);
    secSort.appendChild(buildBox);

    const caveat = el(
      'div',
      { class: 'jr-note', 'data-jr': 'caveat' },
      '普通目标统计圈内可点的大点。角色收益只计算角色实际生效的天赋。'
    );
    secSort.appendChild(caveat);

    const actions = el('div', { class: 'jr-actions' });
    const btnRun = el('button', { type: 'submit', class: 'jr-btn jr-btn-pri', 'data-jr': 'run' }, '开始计算');
    const btnCancel = el('button', { type: 'button', class: 'jr-btn jr-btn-dan jr-hidden', 'data-jr': 'cancel' }, '取消');
    actions.append(btnRun, btnCancel);
    secSort.appendChild(actions);

    const errBox = el('div', { class: 'jr-err jr-hidden', role: 'alert', 'data-jr': 'error' });
    const statusBox = el('div', { class: 'jr-status', 'aria-live': 'polite', 'data-jr': 'status' });
    secSort.append(errBox, statusBox);
    form.appendChild(secSort);

    // Section 5: Results
    const secRes = el('div', { class: 'jr-sec jr-hidden', 'data-jr': 'results' });
    const baseBox = el('div', { class: 'jr-base jr-hidden', 'data-jr': 'baseline' });
    const sumBox = el('div', { class: 'jr-summary', 'data-jr': 'summary' });
    const rowsBox = el('div', { class: 'jr-rows', 'data-jr': 'rows' });
    secRes.append(baseBox, sumBox, rowsBox);
    wrap.appendChild(secRes);

    // Populate initial static options
    setOptions(selType, [
      { value: '6', label: '英雄悲劇 (100-8000)' },
      { value: '7', label: '不朽恨意 (79-30977)' },
    ], '6');
    setOptions(selSocket, [
      { value: '0', label: '全部孔位' },
      ...sockets.map(s => ({ value: String(s.id), label: String(s.code || ('#' + s.id)) })),
    ], '0');
    if (typeof safeApi.build === 'function') {
      const initBuild = safeApi.build();
      if (typeof initBuild === 'string' && initBuild) txtBuild.value = initBuild;
    }

    function setError(msg) {
      errBox.textContent = msg || '';
      errBox.classList.toggle('jr-hidden', !msg);
    }

    function updateRunState() {
      const blocked = !isLocal && sortMode !== 'hits';
      btnRun.disabled = running || blocked;
      btnCancel.classList.toggle('jr-hidden', !running);
      btnCancel.disabled = !running;
    }

    function setSort(mode) {
      const reuse = safeApi.wasm && !running && mode !== sortMode &&
        mode !== 'hits' && sortMode !== 'hits' && !secRes.classList.contains('jr-hidden');
      if (sortMode!==mode) invalidate();
      if (safeApi.wasm && sortMode === 'hits' && mode !== 'hits') window.PoB2Core?.prepareRank?.();
      sortMode = mode;
      for (const [k, b] of sortBtns) b.setAttribute('aria-checked', k === mode ? 'true' : 'false');
      buildBox.classList.toggle('jr-hidden', mode === 'hits');
      setError('');
      updateRunState();
      if (reuse) form.requestSubmit();
    }

    function refreshPool(preserveTarget) {
      const t = Number(selType.value);
      const list = getPool(t);
      const q = inpSearch.value.trim().toLowerCase();
      const prev = preserveTarget ? selTarget.value : '';
      const filtered = list.filter(m => {
        if (!q || m.id === prev) return true;
        const hay = [m.name, m.text, ...(m.cn || []), ...(Array.isArray(m.en) ? m.en : [])].join(' ').toLowerCase();
        return hay.includes(q);
      });
      setOptions(selTarget, [
        { value: '', label: '不限普通目标' },
        ...filtered.map(m => ({ value: m.id, label: m.name || m.id, title: m.text || '' })),
      ], prev);
      syncTarget();
    }

    function syncTarget() {
      const id = selTarget.value;
      inpCount.disabled = !id;
      if (id && (!inpCount.value || Number(inpCount.value) < 1)) inpCount.value = '1';
      const item = id ? getPool(Number(selType.value)).find(m => m.id === id) : null;
      if (item && (item.text || (Array.isArray(item.en) && item.en[0]))) {
        const en = Array.isArray(item.en) && item.en[0] ? ` [${item.en[0]}]` : '';
        targetDesc.textContent = (item.text || item.name) + en;
        targetDesc.classList.remove('jr-hidden');
      } else {
        targetDesc.textContent = '';
        targetDesc.classList.add('jr-hidden');
      }
    }

    function syncOverrides() {
      const is7 = Number(selType.value) === 7;
      secOv.classList.toggle('jr-hidden', !is7);
      if (!is7) return;

      const cur0 = ovSels[0].value || '';
      let cur1 = cur0 ? (ovSels[1].value || '') : '';
      if (cur1 && cur1 === cur0) cur1 = '';

      setOptions(ovSels[0], [
        { value: '', label: '第1条亵渎（不选）' },
        ...overrides.map(o => ({ value: o.id, label: o.name || o.id, title: [o.text, ...(o.en||[]), ...(o.cn||[])].filter(Boolean).join(' · '), disabled: cur1 !== '' && o.id === cur1 })),
      ], cur0);
      setOptions(ovSels[1], [
        { value: '', label: '第2条亵渎（不选）' },
        ...overrides.map(o => ({ value: o.id, label: o.name || o.id, title: [o.text, ...(o.en||[]), ...(o.cn||[])].filter(Boolean).join(' · '), disabled: cur0 !== '' && o.id === cur0 })),
      ], cur1);
      ovSels[1].disabled = !ovSels[0].value;

      const sock = Number(selSocket.value) || 0;
      const nodes = sock ? getNodes(sock) : [];
      const curL0 = (sock && ovSels[0].value) ? (landSels[0].value || '0') : '0';
      let curL1 = (sock && ovSels[1].value) ? (landSels[1].value || '0') : '0';
      if (curL0 !== '0' && curL1 === curL0) curL1 = '0';

      const vals = [curL0, curL1];
      for (let i = 0; i < 2; i++) {
        const other = vals[1 - i];
        setOptions(landSels[i], [
          { value: '0', label: '任意落点' },
          ...nodes.map(n => ({ value: String(n.id), label: n.name || ('#' + n.id), disabled: other !== '0' && String(n.id) === other })),
        ], vals[i]);
        landSels[i].disabled = !sock || !ovSels[i].value;
        const ovObj = overrides.find(o => o.id === ovSels[i].value);
        if (ovObj && ovObj.text) {
          ovDescs[i].textContent = (ovObj.en?.[0] ? ovObj.en[0]+' · ' : '') + ovObj.text;
          ovDescs[i].classList.remove('jr-hidden');
        } else {
          ovDescs[i].textContent = '';
          ovDescs[i].classList.add('jr-hidden');
        }
      }
      ovHint.textContent = sock
        ? '按物品词缀顺序选择。命中数只统计覆盖后保留的普通大点。'
        : '按物品词缀顺序选择。指定孔位后可以限制各自的落点。';
    }

    function syncType() {
      const t = Number(selType.value);
      const cfg = TYPES[t] || TYPES[6];
      setOptions(selLeader, cfg.leaders.map(l => ({ value: l, label: l })), cfg.leaders[0]);
      inpMin.min = String(cfg.min);
      inpMin.max = String(cfg.max);
      inpMax.min = String(cfg.min);
      inpMax.max = String(cfg.max);
      inpMin.value = String(cfg.min);
      inpMax.value = String(cfg.max);
      inpSearch.value = '';
      refreshPool(false);
      if (t !== 7) {
        ovSels[0].value = '';
        ovSels[1].value = '';
      }
      syncOverrides();
      setError('');
    }

    function buildRequest() {
      const type = Number(selType.value);
      const cfg = TYPES[type];
      const min = Number(inpMin.value);
      const max = Number(inpMax.value);
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < cfg.min || max > cfg.max || min > max) {
        return { error: `种子区间须为 ${cfg.min}-${cfg.max} 且最小不大于最大` };
      }
      if (sortMode !== 'hits') {
        if (!isLocal) return { error: '请打开桌面版以使用 DPS / EHP 角色收益计算' };
        if (!txtBuild.value.trim()) return { error: '请粘贴完整 PoB2 角色码/XML 或载入文件' };
      }
      const socket = Number(selSocket.value) || 0;
      const target = selTarget.value || '';
      const count = target ? Math.max(1, Math.floor(Number(inpCount.value) || 1)) : 0;
      const chosenOv = [];
      const chosenLand = [];
      if (type === 7) {
        for (let i = 0; i < 2; i++) {
          if (!ovSels[i].value) break;
          chosenOv.push(ovSels[i].value);
          chosenLand.push(socket ? (Number(landSels[i].value) || 0) : 0);
        }
        if (chosenOv.length === 2 && chosenOv[0] === chosenOv[1]) {
          return { error: '两条亵渎词缀不能相同' };
        }
        if (chosenLand.length === 2 && chosenLand[0] > 0 && chosenLand[0] === chosenLand[1]) {
          return { error: '两条亵渎的期望落点不能为同一点' };
        }
      }
      return {
        req: {
          type,
          leader: selLeader.value,
          socket,
          min,
          max,
          target,
          count,
          overrides: chosenOv,
          landings: chosenLand,
          sort: sortMode,
          build: sortMode==='hits'?'':txtBuild.value,
        },
      };
    }

    function renderResults(req, res) {
      const total = Number(res && res.total) || 0;
      const rawRows = Array.isArray(res && res.rows) ? res.rows : [];
      const rows = rawRows.slice(0, 100);
      const base = res && res.baseline && typeof res.baseline === 'object' ? res.baseline : null;
      const nodeCache = new Map();
      const getNodeName = (sid, nid) => {
        if (!nodeCache.has(sid)) {
          nodeCache.set(sid, new Map(getNodes(sid).map(n => [Number(n.id), String(n.name || ('#' + n.id))])));
        }
        return nodeCache.get(sid).get(Number(nid)) || ('#' + nid);
      };

      if (base) {
        baseBox.replaceChildren();
        const title = base.skill ? `计算基准 · ${base.skill}` : '计算基准';
        baseBox.appendChild(el('div', { class: 'jr-base-t' }, title));
        const parts = [];
        if (typeof base.dps === 'number' && Number.isFinite(base.dps)) parts.push(`DPS ${fmtNum(base.dps)}`);
        if (typeof base.ehp === 'number' && Number.isFinite(base.ehp)) parts.push(`EHP ${fmtNum(base.ehp)}`);
        baseBox.appendChild(el('div', null, parts.join(' ｜ ') || '无基准数值'));
        if (res.existing && socketMap.has(Number(res.existing))) {
          baseBox.appendChild(el('div',{class:'jr-note'},'替换原历史珠宝 · '+socketMap.get(Number(res.existing))));
        }
        baseBox.classList.remove('jr-hidden');
      } else {
        baseBox.classList.add('jr-hidden');
      }

      sumBox.replaceChildren(
        el('span', null, `匹配总数：${total}`),
        el('span', null, total > rows.length ? `显示前 ${rows.length} 条` : `共 ${rows.length} 条`)
      );

      rowsBox.replaceChildren();
      if (!rows.length) {
        rowsBox.appendChild(el('div', { class: 'jr-note' }, '未找到符合条件的种子。'));
      } else {
        rows.forEach((row, idx) => {
          const btn = el('button', {
            type: 'button',
            class: 'jr-row',
            'data-jr': 'row',
            'data-seed': row.seed,
            'data-socket': row.socket,
          });
          const top = el('div', { class: 'jr-rtop' });
          const sockCode = socketMap.get(Number(row.socket)) || ('#' + row.socket);
          top.append(
            el('span', { class: 'jr-seed' }, `#${idx + 1} 种子 ${row.seed}`),
            el('span', { class: 'jr-meta' }, `${sockCode}${req.target ? " · 命中 "+(Number(row.hits)||0) : ""}`)
          );
          btn.appendChild(top);

          if (Array.isArray(row.landings) && row.landings.length) {
            const names = row.landings.map((nid,i) => {
              const mod=overrides.find(o=>o.id===req.overrides[i]);
              return (mod?.name||('第'+(i+1)+'条'))+' → '+(Number(nid)?getNodeName(Number(row.socket),nid):'任意');
            }).join(' ／ ');
            btn.appendChild(el('div', { class: 'jr-land' }, `落点：${names}`));
          }

          const dpsM = fmtMetric('DPS', row.dps, base ? base.dps : undefined);
          const ehpM = fmtMetric('EHP', row.ehp, base ? base.ehp : undefined);
          if (dpsM || ehpM) {
            const mBox = el('div', { class: 'jr-metrics' });
            if (dpsM) mBox.appendChild(el('div', { class: dpsM.cls }, dpsM.text));
            if (ehpM) mBox.appendChild(el('div', { class: ehpM.cls }, ehpM.text));
            btn.appendChild(mBox);
          }

          btn.addEventListener('click', () => {
            for (const c of rowsBox.children) {
              c.classList.remove('jr-active');
              c.removeAttribute('aria-current');
            }
            btn.classList.add('jr-active');
            btn.setAttribute('aria-current', 'true');
            if (typeof safeApi.preview === 'function') safeApi.preview(req, row);
          });
          rowsBox.appendChild(btn);
        });
      }
      secRes.classList.remove('jr-hidden');
    }

    function invalidate() {
      cancel();
      statusBox.textContent='';
      secRes.classList.add('jr-hidden');
      rowsBox.replaceChildren();
      safeApi.clear?.();
    }
    form.addEventListener('input', invalidate);
    form.addEventListener('change', invalidate);
    function cancel() {
      runSeq++;
      if (activeCtrl) {
        activeCtrl.abort();
        activeCtrl = null;
      }
      if (running) {
        running = false;
        statusBox.textContent = '已取消计算';
        updateRunState();
      }
    }

    async function runCalc(e) {
      e.preventDefault();
      setError('');
      const built = buildRequest();
      if (built.error) {
        setError(built.error);
        return;
      }
      if (typeof safeApi.run !== 'function') {
        setError('未提供计算接口');
        return;
      }
      invalidate();
      const seq = ++runSeq;
      const ctrl = new AbortController();
      activeCtrl = ctrl;
      running = true;
      statusBox.textContent = '计算中...';
      updateRunState();

      try {
        const res = await safeApi.run(
          built.req,
          msg => {
            if (seq === runSeq && !ctrl.signal.aborted) statusBox.textContent = String(msg || '');
          },
          ctrl.signal
        );
        if (seq !== runSeq || ctrl.signal.aborted) return;
        running = false;
        activeCtrl = null;
        statusBox.textContent = res?.reused ? '沿用本次扫描 · 已切换排序' : res?.scanned ? '已扫描 '+res.scanned.toLocaleString()+' 组孔位与种子' : '计算完成';
        updateRunState();
        renderResults(built.req, res || {});
      } catch (err) {
        if (seq !== runSeq || ctrl.signal.aborted) return;
        running = false;
        activeCtrl = null;
        statusBox.textContent = '';
        updateRunState();
        setError(err && err.message ? String(err.message) : '计算失败');
      }
    }

    selType.addEventListener('change', syncType);
    selSocket.addEventListener('change', syncOverrides);
    inpSearch.addEventListener('input', () => refreshPool(true));
    selTarget.addEventListener('change', syncTarget);
    ovSels[0].addEventListener('change', syncOverrides);
    ovSels[1].addEventListener('change', syncOverrides);
    landSels[0].addEventListener('change', syncOverrides);
    landSels[1].addEventListener('change', syncOverrides);
    btnCancel.addEventListener('click', cancel);
    form.addEventListener('submit', runCalc);

    syncType();
    setSort('hits');
    if (safeApi.startAbyss) {selType.value='7'; selType.dispatchEvent(new Event('change'));}
    root.__jrCancel = cancel;
    return { cancel, setBuild(value) { fileSeq++; resetBuildCache(); invalidate(); txtBuild.value=value; } };
  };
})();
