'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');

async function run() {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const page = await browser.newPage({offline:true, viewport:{width:1600,height:960}});
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const file = path.resolve(__dirname, '../index.html');
    const html = fs.readFileSync(file, 'utf8').replace('function solveInBrowser(req) {',
      'window.probe={state,solveInBrowser,Backend,serializeCurrentPlan};function solveInBrowser(req) {');
    await page.route('**/index.html', route => route.fulfill({contentType:'text/html',body:html}));
    await page.goto(pathToFileURL(file).href);
    await page.waitForFunction(() => window.probe?.state.tree?.nodes && window.probe.state.currentPlan);
    const solve = req => page.evaluate(r => window.probe.solveInBrowser(r), req);
    const targets = ['11230','14793','16498','25520','33404'];
    for (const config of [{preferred:targets},{weaponSetPreferred:{1:targets}}]) {
      const r = await solve({classId:1,mode:'max_jewels',maxExtraPerJewel:5,...config});
      assert.equal(r.exact,false);
      assert.equal(r.mode,'max_jewels');
      assert.ok(r.totalJewels>0);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
