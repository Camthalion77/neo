'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { createServer } = require('./server.cjs');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neo-web-browser-'));
  const server = createServer({ directory:dir, username:'test', password:'a-long-test-password' });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless:true, ...(process.env.CHROMIUM ? {executablePath:process.env.CHROMIUM} : {}), args:['--no-sandbox'] });
    const context = await browser.newContext({httpCredentials:{username:'test',password:'a-long-test-password'}});
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.error('PAGE ERROR:', e.message); });
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.locator('#fr-name').fill('Γιώργος');
    await page.locator('.fr-choice[data-style="pantser"]').click();
    await page.locator('#fr-done').click();
    await page.locator('.new-book').first().click();
    await page.locator('#editor-view:not([hidden])').waitFor();
    await page.locator('#tp-title').fill('Δοκιμαστικό βιβλίο');
    await page.locator('#tp-title').press('Enter');
    await page.locator('.chapter-body').first().fill('Το πρώτο δοκιμαστικό κείμενο.');
    await page.waitForTimeout(1700);
    await page.locator('#back-to-shelf').click();
    await page.locator('.book').first().waitFor();
    await page.reload();
    await page.locator('.book').first().click();
    await page.locator('.chapter-body').first().waitFor();
    assert.match(await page.locator('.chapter-body').first().innerText(),/δοκιμαστικό κείμενο/);
    assert.equal(await page.locator('html').getAttribute('lang'),'el');
    assert.deepEqual(errors,[]);
    console.log('Browser smoke: Greek interface, new book, editing, save and reload passed.');
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); fs.rmSync(dir,{recursive:true,force:true}); }
})().catch(e => { console.error(e); process.exitCode = 1; });
