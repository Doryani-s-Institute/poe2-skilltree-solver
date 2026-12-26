'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');
async function run() {
  const browser = await chromium.launch({channel:'msedge', headless:true});
  try {
    const page = await browser.newPage({offline:true});
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const file = path.resolve(__dirname,'../index.html');
    for (const [width,height] of [[390,844],[768,1024],[1366,768]]) {
      await page.setViewportSize({width,height});
      await page.goto(pathToFileURL(file).href);
      const view = page.locator('#treeViewport');
      await view.waitFor({state:'visible'});
      const box = await view.boundingBox();
      console.log('viewport',width,box);
      assert(box.width >= width * 0.55 && box.height >= height * 0.4);
      await page.click('#btnToggleInspector');
      await page.waitForSelector('#inspectorPanel',{state:'hidden'});
      await page.click('#btnToggleInspector');
      await page.waitForSelector('#inspectorPanel');
      await page.click('#btnClassSelect');
      await page.waitForSelector('#popClasses:visible');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
