'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

function resolveModulePath() {
  const cliArg = process.argv.find((arg) => arg.startsWith('--module='));
  const raw = cliArg
    ? cliArg.slice('--module='.length)
    : (process.env.TIMELESS_UI_PATH || '../src/frontend/js/timeless_ui.js');
  const fromDir = path.resolve(__dirname, raw);
  if (fs.existsSync(fromDir)) return fromDir;
  return path.resolve(process.cwd(), raw);
}

async function runTests() {
  const modulePath = resolveModulePath();
  assert.ok(fs.existsSync(modulePath), `Module file not found: ${modulePath}`);

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
    const page = await context.newPage();

    await page.setContent(
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '</head><body style="margin:0;padding:12px;background:#090706;">' +
      '<div id="root" style="width:360px;"></div>' +
      '</body></html>'
    );

    await page.addScriptTag({ path: modulePath });

    // Mount with mock API + instrumentation hooks
    await page.evaluate(() => {
      window.__xssTriggered = false;
      window.__mock = {
        focusCalls: [],
        lookupCalls: [],
        searchCalls: [],
        pendingSearches: []
      };

      const pools = {
        6: [
          { id: 'ht_1', name: '鮮血祭儀', text: '攻击击中时附加流血效果\n+20% 暴击伤害' },
          { id: 'ht_2', name: '鋼鐵壁壘', text: '护甲提高 40%，承受物理伤害降低 5%' },
          { id: 'ht_3', name: '狂暴戰吼', text: '战吼冷却恢复速度提高 25%' },
          { id: 'ht_4', name: '聖潔庇護', text: '所有元素抗性 +8%' }
        ],
        7: [
          { id: 'uh_1', name: '永恆獻祭', text: '法术伤害提高 35%，消耗生命替代魔力' },
          { id: 'uh_2', name: '虛無統治', text: '混沌抗性上限 +3%' }
        ]
      };

      const api = {
        sockets: [
          { id: 101, code: 'S05' },
          { id: 202, code: 'S12' }
        ],
        pool(type) {
          return pools[type] || [];
        },
        lookup(type, seed, socketId) {
          window.__mock.lookupCalls.push({ type, seed, socketId });
          if (type === 6 && seed === 1234 && socketId === 101) {
            return [
              {
                nodeId: 5001,
                original: '残酷打击<img src=x onerror="window.__xssTriggered=true">',
                id: 'ht_1',
                name: '鮮血祭儀',
                text: '攻击击中时附加流血效果\n<script>window.__xssTriggered=true</script>',
                allocated: true
              },
              {
                nodeId: 5002,
                original: '坚毅守护',
                id: 'ht_2',
                name: '鋼鐵壁壘',
                text: '护甲提高 40%，承受物理伤害降低 5%',
                allocated: false
              }
            ];
          }
          if (type === 6 && seed === 7777 && socketId === 202) {
            return [
              {
                nodeId: 6001,
                original: '战争号角',
                id: 'ht_3',
                name: '狂暴戰吼',
                text: '战吼冷却恢复速度提高 25%',
                allocated: true
              }
            ];
          }
          if (type === 7 && seed === 25000) {
            return [
              {
                nodeId: 7001,
                original: '魔力洪流',
                id: 'uh_1',
                name: '永恆獻祭',
                text: '法术伤害提高 35%，消耗生命替代魔力',
                allocated: false
              }
            ];
          }
          return [];
        },
        focus(socketId, nodeId) {
          window.__mock.focusCalls.push({ socketId, nodeId });
        },
        search(type, socketId, targets, onProgress, signal) {
          const record = {
            type,
            socketId,
            targets: targets.map((t) => ({ id: t.id, min: t.min })),
            onProgress,
            signal,
            resolve: null,
            reject: null
          };
          const promise = new Promise((resolve, reject) => {
            record.resolve = resolve;
            record.reject = reject;
          });
          window.__mock.searchCalls.push(record);
          window.__mock.pendingSearches.push(record);
          return promise;
        }
      };

      assertMount();
      function assertMount() {
        if (typeof window.mountTimeless !== 'function') {
          throw new Error('window.mountTimeless is not defined');
        }
      }

      window.__unmount = window.mountTimeless(document.getElementById('root'), api);
    });

    // 1. Notice, scoping, no footer, narrow sidebar width fit
    const noticeText = await page.locator('.tj-notice').textContent();
    assert.match(noticeText, /基础.*大点/);
    assert.match(noticeText, /亵渎/);
    assert.match(noticeText, /基石/);

    assert.equal(await page.locator('footer, .tj-footer').count(), 0, 'Should not render an extra footer');

    const styleCheck = await page.evaluate(() => {
      const styleEl = document.getElementById('tj-styles');
      const rootEl = document.querySelector('.tj-root');
      const sheet = styleEl && styleEl.sheet;
      let allPrefixed = Boolean(sheet && sheet.cssRules.length > 0);
      if (sheet) {
        const checkRules = (rules) => {
          for (const rule of rules) {
            if (rule.selectorText) {
              const sels = rule.selectorText.split(',').map((s) => s.trim());
              if (!sels.every((s) => s.startsWith('.tj-'))) allPrefixed = false;
            } else if (rule.cssRules) {
              checkRules(rule.cssRules);
            }
          }
        };
        checkRules(sheet.cssRules);
      }
      return {
        hasStyle: Boolean(styleEl && styleEl.textContent.includes('.tj-root')),
        allPrefixed,
        overflowX: rootEl.scrollWidth > rootEl.clientWidth
      };
    });
    assert.equal(styleCheck.hasStyle, true, 'Scoped tj- styles should be injected');
    assert.equal(styleCheck.allPrefixed, true, 'All CSS selectors must be prefixed with .tj-');
    assert.equal(styleCheck.overflowX, false, 'Panel should fit within 360px sidebar without horizontal overflow');

    // 2. Seed range validation on type 6 (100-8000)
    await page.fill('[data-tj-lookup-seed]', '50');
    await page.click('[data-tj-lookup-submit]');
    const errMsg = await page.locator('.tj-panel:not([hidden]) .tj-error').textContent();
    assert.match(errMsg, /100/);
    assert.match(errMsg, /8000/);
    assert.equal(await page.evaluate(() => window.__mock.lookupCalls.length), 0);

    // 3. Single-socket lookup, 原天赋→新天赋, allocated tag, focus, XSS safety
    await page.fill('[data-tj-lookup-seed]', '1234');
    await page.click('[data-tj-lookup-submit]');

    const cards = page.locator('[data-tj-lookup-results] .tj-card');
    assert.equal(await cards.count(), 2);
    const firstCardText = await cards.nth(0).textContent();
    assert.ok(firstCardText.includes('残酷打击'), 'Should show original notable name');
    assert.ok(firstCardText.includes('→'), 'Should show replacement arrow');
    assert.ok(firstCardText.includes('鮮血祭儀'), 'Should show new notable name');
    assert.ok(firstCardText.includes('已点'), 'Should badge allocated notable');

    // Verify XSS safety
    const xssState = await page.evaluate(() => ({
      triggered: window.__xssTriggered,
      imgCount: document.querySelectorAll('#root img, #root script').length
    }));
    assert.equal(xssState.triggered, false, 'XSS payload must not execute');
    assert.equal(xssState.imgCount, 0, 'HTML tags in API strings must be rendered as text');

    // Focus socket & focus node
    await page.click('[data-tj-focus-socket]');
    await page.click('[data-tj-focus-node="5001"]');
    const focusCalls = await page.evaluate(() => window.__mock.focusCalls);
    assert.deepEqual(focusCalls, [
      { socketId: 101, nodeId: undefined },
      { socketId: 101, nodeId: 5001 }
    ]);

    // Filter only allocated
    await page.check('.tj-filter-check input[type="checkbox"]');
    assert.equal(await cards.count(), 1);
    await page.uncheck('.tj-filter-check input[type="checkbox"]');
    assert.equal(await cards.count(), 2);

    // 4. Switch to type 7 (不朽恨意 79-30977) and verify range & lookup
    await page.click('[data-tj-type="7"]');
    assert.match(await page.locator('[data-tj-range]').textContent(), /79–30977/);
    await page.fill('[data-tj-lookup-seed]', '25000');
    await page.click('[data-tj-lookup-submit]');
    assert.ok((await page.locator('[data-tj-lookup-results]').textContent()).includes('永恆獻祭'));

    // Switch back to type 6 for reverse search tests
    await page.click('[data-tj-type="6"]');

    // 5. Reverse search: max 3 distinct targets, min counts, all sockets (0)
    await page.click('[data-tj-tab="search"]');

    // Picker search using Simplified Chinese matching Traditional notable name (鮮血祭儀)
    const pickerInput = page.locator('input[role="combobox"]');
    await pickerInput.click();
    await pickerInput.fill('鲜血');
    await page.click('[data-tj-pool-id="ht_1"]');

    // Verify already selected option cannot be added again
    await pickerInput.fill('');
    const dupDisabled = await page.locator('[data-tj-pool-id="ht_1"]').isDisabled();
    assert.equal(dupDisabled, true, 'Duplicate target should be disabled');

    // Add 2nd and 3rd distinct targets
    await page.click('[data-tj-pool-id="ht_2"]');
    await page.click('[data-tj-pool-id="ht_3"]');

    assert.equal(await page.locator('[data-tj-targets] .tj-target-row').count(), 3);
    assert.equal(await pickerInput.isDisabled(), true, 'Picker should disable once 3 targets are selected');

    // Increase min count on first target to 2
    await page.locator('[data-tj-target-id="ht_1"] .tj-qty-btn').nth(1).click();
    assert.equal(
      await page.locator('[data-tj-target-id="ht_1"] .tj-qty-input').inputValue(),
      '2'
    );

    // Start Search A (all sockets = 0)
    await page.click('[data-tj-search-start]');

    const searchAMeta = await page.evaluate(() => {
      const rec = window.__mock.searchCalls[0];
      return {
        type: rec.type,
        socketId: rec.socketId,
        targets: rec.targets,
        hasAbortSignal: rec.signal instanceof AbortSignal,
        aborted: rec.signal.aborted
      };
    });
    assert.equal(searchAMeta.type, 6);
    assert.equal(searchAMeta.socketId, 0);
    assert.deepEqual(searchAMeta.targets, [
      { id: 'ht_1', min: 2 },
      { id: 'ht_2', min: 1 },
      { id: 'ht_3', min: 1 }
    ]);
    assert.equal(searchAMeta.hasAbortSignal, true);
    assert.equal(searchAMeta.aborted, false);

    // Report progress on Search A
    await page.evaluate(() => window.__mock.searchCalls[0].onProgress(0.45));
    assert.equal(await page.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '45');
    assert.equal(await page.locator('[data-tj-progress-text]').textContent(), '45%');

    // Start Search B while Search A is still pending (tests abort + stale-async guard)
    await page.selectOption('[data-tj-search-socket]', '202');
    await page.click('[data-tj-search-start]');

    const abortCheck = await page.evaluate(() => ({
      count: window.__mock.searchCalls.length,
      aAborted: window.__mock.searchCalls[0].signal.aborted,
      bSocket: window.__mock.searchCalls[1].socketId
    }));
    assert.equal(abortCheck.count, 2);
    assert.equal(abortCheck.aAborted, true, 'Previous search must be aborted');
    assert.equal(abortCheck.bSocket, 202, 'Single socket selection should pass specific socketId');

    // Resolve Search B first
    await page.evaluate(() => {
      window.__mock.searchCalls[1].onProgress(0.8);
      window.__mock.searchCalls[1].resolve([
        { socketId: 202, seed: 7777, hits: { ht_3: 2 } }
      ]);
    });

    await page.locator('[data-tj-result-seed="7777"]').waitFor();

    // Now fire stale progress & stale resolution from Search A -> must be ignored!
    await page.evaluate(() => {
      window.__mock.searchCalls[0].onProgress(0.12);
      window.__mock.searchCalls[0].resolve([
        { socketId: 101, seed: 9999, hits: 1 }
      ]);
    });
    // Wait a tick to ensure stale promise handlers have flushed
    await page.evaluate(() => new Promise((r) => setTimeout(r, 20)));

    assert.equal(await page.locator('[data-tj-result-seed="7777"]').count(), 1, 'Search B result must remain');
    assert.equal(await page.locator('[data-tj-result-seed="9999"]').count(), 0, 'Stale Search A result must be ignored');
    assert.equal(await page.locator('[data-tj-progress-text]').textContent(), '100%');

    // Verify explicit cancel button aborts Search C
    await page.click('[data-tj-search-start]');
    await page.click('[data-tj-search-cancel]');
    const cancelCheck = await page.evaluate(() => window.__mock.searchCalls[2].signal.aborted);
    assert.equal(cancelCheck, true, 'Cancel button must abort active search');

    // 6. Clicking search result backfills single lookup and runs api.lookup
    await page.click('[data-tj-result-seed="7777"] .tj-result-main');

    assert.equal(await page.locator('[data-tj-tab="lookup"]').getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('[data-tj-lookup-socket]').inputValue(), '202');
    assert.equal(await page.locator('[data-tj-lookup-seed]').inputValue(), '7777');

    const backfilledText = await page.locator('[data-tj-lookup-results]').textContent();
    assert.ok(backfilledText.includes('战争号角'), 'Backfilled lookup should show original notable');
    assert.ok(backfilledText.includes('狂暴戰吼'), 'Backfilled lookup should show replaced notable');
    assert.ok(backfilledText.includes('命中目标'), 'Backfilled lookup should highlight matched search target');

    // 7. Mobile viewport responsiveness check (320px width)
    await page.setViewportSize({ width: 320, height: 640 });
    await page.evaluate(() => {
      document.getElementById('root').style.width = '100%';
    });
    const mobileOverflow = await page.evaluate(() => {
      const rootEl = document.querySelector('.tj-root');
      return rootEl.scrollWidth > rootEl.clientWidth;
    });
    assert.equal(mobileOverflow, false, 'Panel should not overflow horizontally on 320px mobile viewport');

    console.log('ALL TIMELESS UI ASSERTIONS PASSED');
  } finally {
    await browser.close();
  }
}

runTests().catch((err) => {
  console.error('TIMELESS UI TEST FAILED:', err);
  process.exitCode = 1;
});
