const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({channel: 'msedge', headless: true});
  try {
    const page = await browser.newPage({offline: true});
    await page.goto(pathToFileURL(path.join(__dirname, '../index.html')).href);
    await page.locator('#treeViewport').waitFor({state:'visible'});
    await page.click('#btnClassSelect');
    await page.locator('#popClasses').waitFor({state:'visible'});
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1});
