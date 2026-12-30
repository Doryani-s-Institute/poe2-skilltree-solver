'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

const UI_PATH = path.join(__dirname, '../src/frontend/js/jewel_rank_ui.js');

async function mountMock(page, opts) {
  await page.evaluate(({ local }) => {
    window.__xss = 0;
    window.__runs = [];
    window.__previews = [];
    window.__aborted = 0;
    window.__runMode = 'hits';

    const pool6 = [
      { id: 't6_a', name: '無畏之力', text: '增加20%最大生命', en: ['Fearless', '20% increased life'] },
    ];
    const pool7 = [
      { id: 't7_a', name: '血祭狂怒<img src=x onerror="window.__xss=1">', text: '暴擊傷害 +30%', en: ['Blood Fury', '+30% crit multi'] },
      { id: 't7_b', name: '虛空專注', text: '施法速度 +12%', en: ['Void Focus', '+12% cast speed'] },
    ];
    const overrides = [
      { id: 'ov_a', name: '深淵之觸', text: '替換大點為深淵之觸', en: ['Abyss Touch', 'Replace notable'] },
      { id: 'ov_b', name: '骸骨庇護', text: '替換大點為骸骨庇護', en: ['Bone Ward', 'Replace notable'] },
      { id: 'ov_c', name: '冥火印記', text: '替換大點為冥火印記', en: ['Soul Mark', 'Replace notable'] },
    ];
    const nodesBySocket = {
      101: [
        { id: 1001, name: '星辰核心<script>window.__xss=2</script>' },
        { id: 1002, name: '古神低語' },
        { id: 1003, name: '蒼白之壁' },
      ],
      102: [{ id: 2001, name: '北方哨塔' }],
    };

    const api = {
      local,
      sockets: [
        { id: 101, code: 'S05' },
        { id: 102, code: 'S12' },
      ],
      pool: t => (t === 7 ? pool7 : pool6),
      overrides,
      nodes: sid => nodesBySocket[sid] || [],
      build: () => 'INIT_POB2_CODE',
      preview: (req, row) => window.__previews.push({ req, row }),
      run: (req, onProgress, signal) => {
        window.__runs.push(req);
        if (signal) signal.addEventListener('abort', () => { window.__aborted++; });
        onProgress('扫描进度 50%');
        if (window.__runMode === 'slow') {
          return new Promise(resolve => {
            setTimeout(() => {
              resolve({ total: 1, rows: [{ seed: 99999, socket: 101, hits: 9, landings: [1001] }] });
            }, 300);
          });
        }
        if (window.__runMode === 'dps') {
          return Promise.resolve({
            total: 2,
            baseline: { dps: 0, ehp: 10000, skill: '<b>Spark</b>' },
            rows: [
              { seed: 777, socket: 101, hits: 2, landings: [1001, 1002], dps: 2500, ehp: 11250 },
              { seed: 778, socket: 101, hits: 1, landings: [1002], dps: 0, ehp: 9500 },
            ],
          });
        }
        const rows = Array.from({ length: 120 }, (_, i) => ({
          seed: 500 + i,
          socket: 101,
          hits: 3,
          landings: [1001, 1002],
        }));
        return Promise.resolve({ total: 135, rows });
      },
    };
    window.__ctrl = window.mountJewelRank(document.getElementById('app'), api);
  }, opts);
}

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
    page.on('pageerror', e => errors.push(String(e)));

    await page.setContent(
      '<!doctype html><html><body style="margin:0;background:#000"><div id="wrap" style="width:330px;height:680px;overflow-y:auto"><div id="app"></div></div></body></html>'
    );
    await page.addScriptTag({ path: UI_PATH });
    await mountMock(page, { local: true });

    // 1. Defaults (type 6) & switch to type 7
    assert.equal(await page.locator('[data-jr="min"]').inputValue(), '100');
    assert.equal(await page.locator('[data-jr="max"]').inputValue(), '8000');
    assert.equal(await page.locator('[data-jr="overrides-box"]').isVisible(), false);
    assert.equal(await page.locator('[data-jr="build"]').inputValue(), 'INIT_POB2_CODE');

    await page.locator('[data-jr="type"]').selectOption('7');
    assert.equal(await page.locator('[data-jr="min"]').inputValue(), '79');
    assert.equal(await page.locator('[data-jr="max"]').inputValue(), '30977');
    assert.equal(await page.locator('[data-jr="overrides-box"]').isVisible(), true);

    // 2. Target search (English) & selection
    await page.locator('[data-jr="target-search"]').fill('Blood Fury');
    await page.locator('[data-jr="target"]').selectOption('t7_a');
    await page.locator('[data-jr="count"]').fill('2');

    // 3. Ordered overrides & landing constraints
    assert.equal(await page.locator('[data-jr="ov-1"]').isDisabled(), true);
    await page.locator('[data-jr="ov-0"]').selectOption('ov_a');
    assert.equal(await page.locator('[data-jr="ov-1"] option[value="ov_a"]').isDisabled(), true);
    assert.equal(await page.locator('[data-jr="land-0"]').isDisabled(), true); // socket 0 -> any only

    await page.locator('[data-jr="socket"]').selectOption('101');
    assert.equal(await page.locator('[data-jr="land-0"]').isDisabled(), false);
    await page.locator('[data-jr="land-0"]').selectOption('1001');
    await page.locator('[data-jr="ov-1"]').selectOption('ov_b');
    assert.equal(await page.locator('[data-jr="land-1"] option[value="1001"]').isDisabled(), true);
    await page.locator('[data-jr="land-1"]').selectOption('1002');

    // 4. Offline run (hits), 100-row cap, landings, XSS safety, preview click & keyboard
    await page.locator('[data-jr="run"]').click();
    await page.locator('[data-jr="row"]').first().waitFor({ state: 'visible' });
    assert.equal(await page.locator('[data-jr="row"]').count(), 100);
    assert.match(await page.locator('[data-jr="summary"]').textContent(), /135/);
    assert.match(await page.locator('[data-jr="row"]').first().textContent(), /星辰核心.*古神低語/);
    assert.equal(await page.evaluate(() => window.__xss), 0);

    const req0 = await page.evaluate(() => window.__runs[0]);
    assert.deepEqual(req0.overrides, ['ov_a', 'ov_b']);
    assert.deepEqual(req0.landings, [1001, 1002]);
    assert.equal(req0.type, 7);
    assert.equal(req0.socket, 101);
    assert.equal(req0.target, 't7_a');
    assert.equal(req0.count, 2);
    assert.equal(req0.sort, 'hits');

    await page.locator('[data-jr="row"]').nth(0).click();
    await page.locator('[data-jr="row"]').nth(1).focus();
    await page.keyboard.press('Enter');
    const previews = await page.evaluate(() => window.__previews);
    assert.equal(previews.length, 2);
    assert.equal(previews[0].req.socket, 101);
    assert.equal(previews[0].row.seed, 500);
    assert.equal(previews[1].row.seed, 501);

    // 5. DPS mode, file load, baseline 0 guard (no false %)
    await page.locator('[data-jr="sort-dps"]').click();
    assert.equal(await page.locator('[data-jr="build-box"]').isVisible(), true);
    await page.locator('[data-jr="build-file"]').setInputFiles({
      name: 'char.xml',
      mimeType: 'application/xml',
      buffer: Buffer.from('<PathOfBuilding><Build level="95"/></PathOfBuilding>'),
    });
    await page.waitForFunction(() => document.querySelector('[data-jr="build"]').value.includes('<PathOfBuilding>'));
    await page.evaluate(() => { window.__runMode = 'dps'; });
    await page.locator('[data-jr="run"]').click();
    await page.locator('[data-jr="baseline"]').waitFor({ state: 'visible' });

    const baseText = await page.locator('[data-jr="baseline"]').textContent();
    assert.match(baseText, /<b>Spark<\/b>/);
    assert.equal(await page.locator('[data-jr="baseline"] b').count(), 0);
    const row0Text = await page.locator('[data-jr="row"]').first().textContent();
    assert.match(row0Text, /DPS 2,500 \(\+2,500, 基准0\)/);
    assert.doesNotMatch(row0Text, /Infinity|NaN/);
    assert.match(row0Text, /EHP 11,250 \(\+1,250, \+12\.5%\)/);

    // 6. Cancel & stale result guard (UI button + returned handle)
    await page.evaluate(() => { window.__runMode = 'slow'; });
    await page.locator('[data-jr="run"]').click();
    await page.locator('[data-jr="cancel"]').click();
    await page.waitForTimeout(360);
    assert.match(await page.locator('[data-jr="status"]').textContent(), /已取消/);
    assert.equal(await page.locator('[data-jr="row"][data-seed="99999"]').count(), 0);

    await page.locator('[data-jr="run"]').click();
    await page.evaluate(() => window.__ctrl.cancel());
    await page.waitForTimeout(360);
    assert.equal(await page.evaluate(() => window.__aborted), 2);
    assert.equal(await page.locator('[data-jr="row"][data-seed="99999"]').count(), 0);

    // 7. Layout check at 300px & 360px (no horizontal overflow, parent scrolls)
    for (const w of [300, 360]) {
      const box = await page.evaluate(width => {
        document.getElementById('wrap').style.width = width + 'px';
        const r = document.querySelector('[data-jr="root"]');
        const cs = getComputedStyle(r);
        return { sw: r.scrollWidth, cw: r.clientWidth, oy: cs.overflowY };
      }, w);
      assert.ok(box.sw <= box.cw + 1, `overflow at ${w}px: ${box.sw} > ${box.cw}`);
      assert.equal(box.oy, 'visible');
    }

    // 8. Non-local mode: desktop notice + dps blocked + offline hits works
    await mountMock(page, { local: false });
    assert.equal(await page.locator('[data-jr="local-notice"]').isVisible(), true);
    assert.match(await page.locator('[data-jr="local-notice"]').textContent(), /桌面版/);
    await page.locator('[data-jr="sort-dps"]').click();
    assert.equal(await page.locator('[data-jr="run"]').isDisabled(), true);
    await page.locator('[data-jr="sort-hits"]').click();
    assert.equal(await page.locator('[data-jr="run"]').isDisabled(), false);
    await page.locator('[data-jr="run"]').click();
    await page.locator('[data-jr="row"]').first().waitFor({ state: 'visible' });

    assert.deepEqual(errors, []);
    console.log('PASS: jewel_rank_mock all checks succeeded');
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
