const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const preview = require('../scripts/preview.cjs');

async function run() {
  const server = preview();
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const press = key => page.keyboard.press(key);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      if (!request.url().startsWith(url)) errors.push('Unexpected request ' + request.url());
    });
    page.setDefaultTimeout(3000);
    const active = () => page.evaluate(() => {
      const el = document.activeElement;
      return el.id || el.getAttribute('aria-label') || el.textContent;
    });
    const option = text => page.getByRole('button', { name: text }).first().click();
    const title = () => page.textContent('#title');
    await page.goto(url);
    assert.equal(await active(), 'Netflix');
    await press('ArrowRight');
    assert.equal(await active(), 'YouTube');
    await press('Enter');
    assert.match(await page.textContent('#toast'), /Preview/);
    await press('ArrowDown');
    assert.equal(await active(), 'HDMI 1');
    await press('ArrowUp');
    assert.equal(await active(), 'YouTube');
    await press('ArrowUp');
    assert.equal(await active(), 'edit');
    await press('Enter');
    assert.equal(await title(), 'Edit favourites');
    await press('Enter');
    assert.equal(await active(), 'Move right');
    await press('Enter');
    await press('Escape');
    await press('Escape');
    assert.equal(await active(), 'edit');
    await page.reload();
    assert.equal(await active(), 'YouTube');
    await page.click('#settings');
    await press('Enter');
    assert.equal(await page.getAttribute('body', 'data-wall'), 'Dusk');
    await option('Input names');
    await option('HDMI 1');
    await page.fill('input', 'Console');
    await option('Save');
    await press('Escape');
    await press('Escape');
    await page.reload();
    assert.equal(await page.getAttribute('body', 'data-wall'), 'Dusk');
    assert.equal(await page.textContent('#inputs button:nth-child(2)'), 'Console');
    await page.click('#apps');
    await option('Add shortcut');
    await page.fill('input:first-of-type >> nth=0', 'Local');
    await press('Enter');
    await page.keyboard.type('local.example');
    await press('Enter');
    await press('Enter');
    assert.equal(await title(), 'All apps');
    assert.equal(await active(), 'Local');
    await press('Escape');
    await page.click('#search');
    await page.fill('#query', 'loc');
    assert.equal(await page.locator('.entry').count(), 1);
    await press('Enter');
    assert.equal(await active(), 'Local');
    await press('Escape');
    await page.click('#edit');
    await option('YouTube');
    await option('Replace');
    await option('Local');
    await option('Done');
    assert.equal(await page.getAttribute('#favourites button', 'aria-label'), 'Local');
    await page.click('#settings');
    await option('Remove shortcuts');
    await option('Local');
    await press('Escape');
    assert.equal(await page.locator('[data-app="local.example"]').count(), 0);
    await page.reload();
    assert.equal(await page.locator('#favourites .tile').count(), 6);
    await page.clock.install();
    await page.reload();
    await page.clock.fastForward(121000);
    assert.ok(await page.isVisible('#idle'));
    await press('Enter');
    assert.ok(await page.isHidden('#idle'));
    assert.ok(await page.isHidden('#toast'));
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => {
      window.calls = [];
      window.PalmServiceBridge = class {
        call(uri, payload) {
          window.calls.push([uri, JSON.parse(payload)]);
          this.onservicecallback(JSON.stringify({ returnValue: true, exist: false }));
        }
      };
    });
    await page.reload();
    await page.click('#inputs button:nth-child(3)');
    assert.deepEqual(await page.evaluate(() => window.calls[0]),
      ['luna://com.webos.applicationManager/launch', { id: 'com.webos.app.hdmi2' }]);
    await page.click('#apps');
    assert.ok(await page.isVisible('.missing'));
    assert.ok(await page.isVisible('[data-app="io.github.kkieren999.beyondbrowser"]'));
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 461 })));
    assert.ok(await page.isHidden('#overlay'));
    await press('Escape');
    assert.equal(await title(), 'Close BeyondOS?');
    await press('Enter');
    assert.ok(await page.isHidden('#overlay'));
    assert.deepEqual(errors, []);
    console.log('Browser checks passed, including keyboard, local settings, idle and mocked webOS.');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
