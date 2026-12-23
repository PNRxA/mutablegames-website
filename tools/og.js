// Takes the picture that is shown when somebody shares the page: node tools/og.js (needs Playwright)
'use strict';
const path = require('node:path');
const { chromium } = require('playwright');
const { start, PUBLIC } = require('../tests/serve.js');

(async () => {
  const { server, origin } = await start();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.route(`${origin}/og`, (route) => route.fulfill({ path: path.join(__dirname, 'og.html') }));
  await page.goto(`${origin}/og`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(PUBLIC, 'img/og.jpg'), quality: 90 });
  await browser.close();
  server.close();
})();
