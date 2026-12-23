const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { parse } = require('../browser-service/reader.js');
const preview = require('../scripts/preview.cjs');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const sample = `
  <title>Test article</title>
  <script>window.open("https://ads.example.org/")</script>
  <iframe src="https://ads.example.org/"></iframe>
  <div class="popup">Subscribe to continue</div>
  <p>Welcome &lt;b&gt;reader&lt;/b&gt;.</p>
  <a href="/next">Read more</a>
  <a href="https://doubleclick.net/">Blocked destination</a>
  <img src="https://pixel.example.org/">
`;
const popupPage = `
  <button id="attempt">Try pop-ups</button>
  <a target="_blank" href="https://popup.example.org/">New window</a>
  <script>
    document.getElementById('attempt').onclick = () => {
      const child = window.open('https://popup.example.org/');
      alert('intrusive dialog');
      try { top.location.href = 'https://popup.example.org/'; } catch (_) {}
      document.body.dataset.result = child ? 'opened' : 'blocked';
    };
  </script>`;

async function run() {
  const reads = [];
  let resume, signal;
  const reading = new Promise(resolve => { signal = resolve; });
  const server = preview(async url => {
    reads.push(url);
    if (url.includes('/slow')) await new Promise(resolve => { resume = resolve; signal(); });
    if (url.includes('/failure')) return { returnValue: false, errorText: 'Failed safely' };
    return parse(url.includes('/next') ? '<title>Next page</title><p>More</p>' : sample, url);
  });
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const start = origin + '/browser/';
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    const errors = [];
    const external = [];
    const key = name => page.keyboard.press(name);
    const get = name => page.getByRole('button', { name, exact: true });
    const active = () => page.evaluate(() => document.activeElement.id || document.activeElement.getAttribute('aria-label'));
    const enter = async (value, selector = '#query') => {
      await page.fill(selector, value);
      await key('Enter');
    };
    const waitFor = text => page.getByText(text, { exact: true }).filter({visible:true}).first().waitFor();
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', async dialog => { errors.push('dialog'); await dialog.dismiss(); });
    context.on('page', () => errors.push('popup'));
    await context.route(/^https:/, route => {
      external.push(route.request().url());
      if (route.request().url() === 'https://example.org/green.webm') {
        // Four seconds of a solid colour, generated with ffmpeg's color source.
        return route.fulfill({ contentType: 'video/webm', path: path.join(__dirname, 'fixtures/green.webm') });
      }
      return route.fulfill({ contentType: 'text/html', body: popupPage });
    });
    await page.goto(start);
    assert.equal(await active(), 'query');
    await key('ArrowDown');
    assert.equal(await active(), 'Gutenberg');
    await key('ArrowRight');
    assert.equal(await active(), 'NASA');
    await key('ArrowUp');
    await key('ArrowUp');
    assert.equal(await active(), 'protection');
    await key('Enter');
    await waitFor('Browsing protection');
    await key('Escape');
    await page.click('#tour');
    await get('Test the blocklist').click();
    assert.match(await page.innerText('#notice'), /Blocked doubleclick/);
    await key('Escape');
    for (const bad of ['javascript:alert(1)', 'data:text/html,bad', 'file:///foo', 'http://example.org',
      'https://127.0.0.1/', 'https://a:b@example.org', 'https://example.org:8080', 'sub.doubleclick.net']) {
      await enter(bad);
      assert.ok(await page.isVisible('#notice'));
      assert.ok(await page.isVisible('#home'));
    }
    assert.deepEqual(reads, []);
    assert.deepEqual(external, []);
    await enter('tv browsers');
    await waitFor('Test article');
    assert.equal(reads[0], 'https://html.duckduckgo.com/html/?q=tv%20browsers');
    assert.match(await page.innerText('article'), /4 page elements removed/);
    assert.equal(await page.locator('article b, article iframe, article img, article script').count(), 0);
    assert.doesNotMatch(await page.innerText('article'), /Blocked destination|Subscribe to continue/);
    await page.click('#save');
    await get('Read more').click();
    await waitFor('Next page');
    await key('Escape');
    await waitFor('Test article');
    await page.click('#forward');
    await waitFor('Next page');
    await page.click('#homeButton');
    await page.click('#history');
    await get('Clear history').click();
    await waitFor('No recent visits.');
    await key('Escape');
    await page.reload();
    await page.click('#bookmarks');
    await page.locator('#panel .row .item').click();
    await waitFor('Test article');
    await page.click('#save');
    await page.click('#homeButton');
    await get('Add').click();
    await page.fill('input[placeholder="Website address"]', 'example.org');
    await page.fill('input[placeholder="Name (optional)"]', 'Saved site');
    await get('Save bookmark').click();
    await page.reload();
    await get('Saved site').click();
    await waitFor('Test article');
    await enter('example.org/slow', '#address');
    await reading;
    assert.equal(typeof resume, 'function');
    await page.click('#homeButton');
    resume();
    await enter('example.org/failure');
    await waitFor('Failed safely');
    assert.deepEqual(external, []);
    assert.equal(await page.locator('iframe').count(), 0);
    await page.click('#change');
    await page.locator('#panel .item').last().click();
    const frame = page.frameLocator('iframe');
    await frame.locator('#attempt').click();
    assert.equal(await frame.locator('body').getAttribute('data-result'), 'blocked');
    await frame.locator('a').click();
    assert.equal(context.pages().length, 1);
    assert.equal(page.url(), start);
    assert.deepEqual(external, ['https://example.org/failure']);
    await enter('https://popads.net/', '#address');
    assert.match(await page.innerText('#notice'), /Blocked popads/);
    assert.deepEqual(external, ['https://example.org/failure']);
    await page.click('#homeButton');
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await page.textContent('#protection span'), 'Reader');
    await enter('https://example.org/green.webm');
    assert.deepEqual(external, ['https://example.org/failure'], 'Video requires a play gesture');
    await get('Play video').click();
    await page.waitForFunction(() => document.querySelector('video').currentTime > 0);
    assert.equal(external[1], 'https://example.org/green.webm');
    await key('Escape');
    assert.equal(await page.locator('video').count(), 0);
    await enter('https://doubleclick.net/video.mp4');
    assert.equal(await page.locator('video').count(), 0);
    await page.addInitScript(() => {
      window.calls = [];
      window.PalmServiceBridge = class {
        call(uri, payload) {
          const { url } = JSON.parse(payload);
          window.calls.push([uri, url]);
          this.onservicecallback(JSON.stringify({ returnValue: true, url, title: 'TV bridge', blocked: 0,
            blocks: [{ type: 'text', text: '<img onerror=alert(1)>' }, { type: 'link', url: 'https://popads.net/', text: 'bad' }] }));
        }
      };
    });
    await page.reload();
    await key('Enter');
    await enter('example.org');
    await waitFor('TV bridge');
    assert.equal(await page.locator('article img, article button').count(), 0);
    assert.deepEqual(await page.evaluate(() => window.calls), [
      ['luna://io.github.kkieren999.beyondbrowser.reader/read', 'https://example.org/']
    ]);
    await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { keyCode: 461 })));
    assert.ok(await page.isVisible('#home'));

    execFileSync(process.execPath, [require.resolve('../scripts/export-browser.cjs')]);
    const offline = await browser.newPage();
    offline.setDefaultTimeout(2500);
    offline.on('pageerror', e => errors.push(e.message));
    await offline.goto(pathToFileURL(path.resolve(__dirname, '../dist/Beyond-Browser-preview.html')).href);
    await offline.click('#shieldTest');
    assert.equal(await offline.locator('.timeline .skipped').count(), 3);
    assert.equal(await offline.evaluate(() => typeof window.Hls), 'function');
    await offline.keyboard.press('Escape');
    await offline.click('#tour');
    await offline.getByText('Test the blocklist').click();
    assert.match(await offline.innerText('#notice'), /Blocked doubleclick/);
    assert.deepEqual(errors, []);
    console.log('Beyond Browser passed Reader, blocking, sandbox, navigation, storage, TV bridge and export checks.');
  } finally {
    if (resume) resume();
    if (browser) await browser.close();
    server.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
