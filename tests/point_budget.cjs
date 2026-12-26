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
    for (const mode of ['min_points','max_jewels']) {
      const req = {classId:10,mode,preferred:['32763'],pointCap:21};
      await assert.rejects(solve(req), /21/);
      req.pointCap = 22;
      assert.equal((await solve(req)).totalPoints, 22);
      await assert.rejects(solve({...req, weaponSetPreferred:{1:['52980']}}), /22/);
    }
    const ids = await page.evaluate(() => Object.values(probe.state.tree.nodes)
      .filter(n=>/^S(01|06|11|16|21|26|31|36|41|46|51|56)$/.test(n.code)).map(n=>n.id));
    assert.equal(ids.length,12);
    await assert.rejects(solve({classId:10,mode:'max_jewels',preferred:ids,maxExtraPerJewel:5}),/123/);
    const plan = {n:'Budget',v:'1.0',c:10,p:ids,a:['10364']};
    await page.click('#btnImportPlan');
    await page.fill('#inputImportCode','POE2J2:'+Buffer.from(JSON.stringify(plan)).toString('base64url'));
    await page.click('#btnConfirmImport');
    await page.waitForSelector('#modalImport',{state:'hidden'});
    await page.click('#btnModeMaxJewels');
    await page.click('#btnGenerate');
    await page.waitForSelector('#errorBanner:visible');
    assert.match(await page.locator('#errorBannerText').textContent(),/123/);
    assert.deepEqual(await page.evaluate(()=>probe.serializeCurrentPlan().allocated),['10364']);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
