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
    for (const invalid of [{requiredSockets:['S61']},{requiredSockets:['10364']},
      {maxWeaponSets:2,weaponSetPreferred:{3:['10364']}},{weaponSetPreferred:{4:['10364']}},
      {extraStartNodes:['10364']},{mode:'typo'},{pointCap:-1},{weaponSetBudget:-1},{maxWeaponSets:4}]) {
      for (const mode of ['min_points','max_jewels']) await assert.rejects(solve({classId:10,mode,...invalid}));
    }
    assert.equal((await solve({classId:10,requiredSockets:['32763']})).totalPoints,22);
    assert.deepEqual((await solve({classId:10,maxWeaponSets:3,weaponSetPreferred:{3:['10364']}})).weaponSets['3'],['10364']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
