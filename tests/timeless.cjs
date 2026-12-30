'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
require('../src/frontend/js/timeless_data.js');
require('../src/frontend/js/timeless.js');

async function main() {
  const api=Timeless.create(require('../src/frontend/assets/tree_1_0.json'),TimelessData);
  assert.equal(api.sockets.length,60);
  assert.equal(api.sockets[4].id,21984);
  assert.equal(TimelessData.slots.indexOf(21984),20);
  assert.equal(new Timeless.Roller().socketKey(6790,6,20),17962);
  assert.deepEqual(api.lookup(6,6790,21984).map(r=>r.en[0]),[
    'Survival Plan','Sensible Precautions','Steel Bastion',"Spider's Lesson",'Born of Middengard','Firedancer'
  ]);
  assert.equal(api.lookup(7,30977,21984)[1].en[0],'Barbed Allegiance');
  assert(!api.lookup(6,8000,33631).some(r=>r.nodeId===11184));
  assert(!api.pool(7).some(r=>r.id==='abyss_notable_22'));
  for (const [t,n] of [[6,99],[6,8001],[7,78],[7,30978],[6,100.5],[5,333]])
    assert.throws(()=>api.lookup(t,n,21984),RangeError);
  assert.throws(()=>api.lookup(6,6790,0),RangeError);
  const both=await api.search(6,21984,[{id:'kalguur_notable20',min:1},{id:'kalguur_notable18',min:1},{id:'kalguur_notable25',min:1}]);
  assert(both.some(r=>r.seed===6790));
  const abort=new AbortController();
  await assert.rejects(api.search(7,0,[{id:'abyss_notable_1',min:2}],()=>abort.abort(),abort.signal),{name:'AbortError'});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {
    const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(__dirname,'../index.html')).href);
    await page.waitForFunction(()=>document.querySelector('#lblLegionBtn')?.textContent.includes('种子'));
    await page.click('#btnLegionKeystones');
    await page.selectOption('[data-tj-lookup-socket]','21984');
    await page.fill('[data-tj-lookup-seed]','6790');
    await page.click('[data-tj-lookup-submit]');
    assert.equal(await page.locator('[data-tj-node-id]').count(),6);
    await page.click('[data-tj-focus-node="7782"]');
    if(process.env.TIMELESS_SHOT) await page.screenshot({path:process.env.TIMELESS_SHOT});
    await page.click('[data-tj-tab="search"]');
    await page.selectOption('[data-tj-search-socket]','21984');
    await page.fill('#timelessPanel input[role="combobox"]','炽炎之地');
    await page.click('[data-tj-pool-id="kalguur_notable1"]');
    await page.locator('.tj-qty-btn').nth(1).click();
    await page.click('[data-tj-search-start]');
    await page.click('[data-tj-result-seed="184"] .tj-result-main');
    assert.equal(await page.locator('[data-tj-lookup-seed]').inputValue(),'184');
    assert.equal(await page.locator('.tj-card-matched').count(),2);
    await page.click('#showKeystones');
    assert.equal(await page.locator('[data-legion-locate]').count(),17);
    await page.click('#showSeeds');
    await page.click('[data-tj-type="7"]');
    await page.fill('[data-tj-lookup-seed]','30977');
    await page.click('[data-tj-lookup-submit]');
    assert.match(await page.locator('[data-tj-node-id="7782"]').textContent(),/帶刺忠誠/);
    await page.selectOption('[data-tj-lookup-socket]','33631');
    assert.equal(await page.locator('[data-tj-node-id]').count(),0);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1});
