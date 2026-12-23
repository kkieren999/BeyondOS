// End-to-end stream checks. Every external request is intercepted.
// The two local H.264/TS fixtures are 2s colour cards made with ffmpeg.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const preview = require('../scripts/preview.cjs');
const { parse } = require('../browser-service/reader');

const origin = 'https://media.example.org';
const variant = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=250000,RESOLUTION=256x144\n';
const header = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:2\n';
const end = '#EXT-X-ENDLIST\n';
const segment = name => '#EXTINF:2.000,\n' + name + '\n';
const playlist = header + segment('part0.ts?sig=a%2Bb') +
  '#EXT-X-CUE-OUT:2\n' + segment('insert.ts') + '#EXT-X-CUE-IN\n' +
  segment('https://doubleclick.net/paid.ts') + segment('ads/spot.ts') + segment('part1.ts') + end;
const samples = {
  '/master.m3u8': variant + 'movie.m3u8\n' +
    '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1024x576\nads/stream.m3u8\n',
  '/movie.m3u8': playlist,
  '/ambiguous.m3u8': header + '#EXT-X-CUE-OUT:2\n' + segment('insert.ts') + end,
  '/blocked.m3u8': variant + 'https://doubleclick.net/bad.m3u8\n',
  '/live.m3u8': header + segment('insert.ts'),
  '/encrypted.m3u8': header + '#EXT-X-KEY:METHOD=AES-128,URI="key"\n' + segment('insert.ts') + end
};
const website = `
  <title>Community cinema</title>
  <script>window.open('https://popup.example.org/')</script>
  <div class="popup"><a href="/sponsor.mp4">Play now</a></div>
  <video src="/ads/trailer.mp4"></video>
  <video src="https://doubleclick.net/advert.mp4"></video>
  <video title="Feature presentation"><source src="/master.m3u8"></video>
  <iframe src="https://popup.example.org/"></iframe>
`;
async function testPlayback() {
  const server = preview(url => parse(website, url));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const start = 'http://127.0.0.1:' + server.address().port + '/browser/';
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  page.setDefaultTimeout(5500);
  const events = [];
  const requests = [];
  const headers = { 'Access-Control-Allow-Origin': '*' };
  const play = () => page.getByText('Play video', { exact: true }).click();
  const enter = async value => {
    await page.fill('#query', value);
    await page.keyboard.press('Enter');
  };
  page.on('popup', () => events.push('popup'));
  page.on('dialog', dialog => { events.push('alert'); dialog.dismiss(); });
  page.on('pageerror', e => events.push(e.message));
  await page.context().route(/^https:/, async route => {
    const request = route.request();
    const url = new URL(request.url());
    requests.push(url.href);
    if (url.origin !== origin || request.headers().referer || request.headers().cookie) {
      events.push('Unexpected contact or credentials');
      return route.abort();
    }
    if (samples[url.pathname]) return route.fulfill({
      headers, contentType: 'application/vnd.apple.mpegurl', body: samples[url.pathname]
    });
    if (url.pathname === '/redirect.m3u8') return route.fulfill({
      status: 302, headers: { ...headers, location: 'https://doubleclick.net/ad.m3u8' }
    });
    if (/^\/part[01]\.ts$/.test(url.pathname)) {
      return route.fulfill({ headers, contentType: 'video/mp2t',
        path: path.join(__dirname, 'fixtures/stream', url.pathname.slice(1)) });
    }
    events.push('Unfiltered URL ' + url.href);
    await route.abort();
  });

  try {
    await page.goto(start);
    await page.click('#shieldTest');
    assert.equal(await page.locator('.timeline .skipped').count(), 3);
    assert.equal(await page.locator('.timeline .kept').count(), 2);
    await page.keyboard.press('Escape');
    await enter(origin + '/film');
    await page.waitForSelector('.streamCard');
    assert.equal(await page.locator('.streamCard').count(), 1);
    assert.equal(await page.locator('iframe').count(), 0);
    assert.match(await page.innerText('.streamTitle'), /3 sources hidden/);
    assert.doesNotMatch(await page.innerText('article'), /Play now/);
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'streamCard');
    await page.keyboard.press('Enter');
    assert.deepEqual(requests, []);
    await play();
    await page.waitForFunction(() => document.querySelector('video').currentTime > 2.2);
    assert.equal(await page.innerText('#change span'), '3 segments skipped');
    // The two actual decoded clips are blue and green. Checking the second colour
    // catches joins where the clock advances but the decoder stays on frame one.
    const secondClip = await page.evaluate(() => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(document.querySelector('video'), 0, 0, 1, 1);
      const [, green, blue] = ctx.getImageData(0, 0, 1, 1).data;
      return green > 150 && green > blue;
    });
    assert.ok(secondClip, 'The second clip should actually render');
    assert.deepEqual(requests, ['/master.m3u8', '/movie.m3u8', '/part0.ts?sig=a%2Bb', '/part1.ts'].map(p => origin + p));
    const length = await page.evaluate(() => document.querySelector('video').duration);
    assert.ok(length >= 3.9 && length <= 4.1, 'Expected four seconds of retained content');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.streamCard');
    await page.click('#homeButton');
    for (const bad of ['ambiguous', 'blocked', 'live', 'encrypted', 'redirect']) {
      requests.length = 0;
      const address = origin + '/' + bad + '.m3u8';
      await enter(address);
      await play();
      await page.getByText('Try again', { exact: true }).waitFor();
      assert.deepEqual(requests, [address]);
      assert.equal(await page.locator('iframe').count(), 0);
      await page.click('#homeButton');
    }
    assert.deepEqual(events, []);
    console.log('Filtered HLS played both clips. No pop-ups or ad requests. Unsupported streams stayed closed.');
  } catch (error) {
    console.log({ requests, events, status: await page.innerText('body') });
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
}

testPlayback().catch(error => { console.error(error); process.exitCode = 1; });
