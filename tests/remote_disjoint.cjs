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
    for (const [ks,main,target] of [['25520','34621','20677'],['64601','52464','24062']]) {
      const plan = {n:'Remote',v:'1.0',c:10,p:[main],a:[],wsp:{1:[target]},jw:[{nodeId:ks,mode:'from_nothing',visible:true}]};
      await page.click('#btnImportPlan');
      await page.fill('#inputImportCode','POE2J2:'+Buffer.from(JSON.stringify(plan)).toString('base64url'));
      await page.click('#btnConfirmImport');
      await page.waitForSelector('#modalImport',{state:'hidden'});
      await page.click('#btnGenerate');
      await page.waitForFunction(()=>!probe.state.solving);
      const applied = await page.evaluate(()=>({p:probe.serializeCurrentPlan(),
        counter:document.querySelector('#lblPointCounter').textContent,toast:document.querySelector('#lblStatusToast').textContent}));
      assert.ok(applied.p.allocated.includes(main));
      assert.ok(applied.p.weaponSets[1].includes(target));
      assert.ok(!applied.p.weaponSets[1].some(id=>applied.p.allocated.includes(id)));
      assert.match(applied.counter,/14\s*\/\s*123/);
      assert.match(applied.toast,/14/);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
