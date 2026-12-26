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
    const {execFileSync} = require('node:child_process');
    const root = path.resolve(__dirname,'..');
    const cli = process.env.PASSIVE_TEST_CLI || path.join(root,'cli.exe');
    const runCli = req => JSON.parse(execFileSync(cli,['--solver-dir',root,'solve','--req','-'],
      {input:JSON.stringify(req),encoding:'utf8'}));
    for (const format of ['poe2j2','poe2p2']) {
      for(const req of [{classId:2,extraStartNodes:['54447'],preferred:['4739']},
        {classId:10,preferred:['40318'],remoteEligible:['40318'],requiredSockets:['32763']}]) {
        const out = runCli(req);
        await page.click('#btnImportPlan');
        await page.fill('#inputImportCode',out[format]);
        await page.click('#btnConfirmImport');
        await page.waitForSelector('#modalImport',{state:'hidden'});
        for(let i=0;i<2;i++){
          const p = await page.evaluate(()=>probe.serializeCurrentPlan());
          assert.deepEqual(p.allocated.sort(),out.result.allocated.sort());
          assert.deepEqual(p.extraStartNodes,req.extraStartNodes||[]);
          assert.deepEqual(p.requiredSockets,req.requiredSockets||[]);
          assert.deepEqual(p.remoteOrigins,out.result.remoteAllocated||[]);
          await page.click('#btnGenerate');
          await page.waitForFunction(()=>!probe.state.solving);
          assert.equal(await page.locator('#errorBanner').isVisible(),false);
        }
      }
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
