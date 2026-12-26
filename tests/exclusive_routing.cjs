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
    const r = await page.evaluate(() => {
      const {state, solveInBrowser} = probe;
      const nodes = {};
      state.adj = new Map();
      for(let i=0;i<5;i++){
        const id = String(i);
        nodes[id] = {id,kind:i?'notable':'start',x:i*100,y:0};
        state.adj.set(id,[]);
      }
      for(const [a,b] of ['01','12','03','32','34']){
        state.adj.get(a).push(b);
        state.adj.get(b).push(a);
      }
      state.tree = {nodes,classes:[{id:1,startNode:'0'}],maxPoints:123};
      state.startNodeSet = new Set(['0']);
      state.classById = new Map([[1,state.tree.classes[0]]]);
      return solveInBrowser({classId:1,weaponSetPreferred:{1:['1','4'],2:['2']},weaponSetBudget:24});
    });
    assert.deepEqual(r.allocated,['3']);
    assert.deepEqual(r.weaponSets[1].sort(),['1','4']);
    assert.deepEqual(r.weaponSets[2],['2']);
    assert.equal(r.effectivePoints,3);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1});
