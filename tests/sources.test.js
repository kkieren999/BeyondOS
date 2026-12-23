const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../browser-service/reader');

const base = 'https://example.org/watch/123';

test('discovers explicit HTML video sources and direct links, preserving signed queries', () => {
  const page = parse(`
    <video src="../feature.MP4?sig=A%2Fb&amp;t=1#start" title="Feature &amp; credits"></video>
    <video aria-label="Full film">
      <source src="//cdn.example.org/main.m3u8" type="application/vnd.apple.mpegurl">
      <source src="film.webm" label="720p" type='video/webm; codecs="vp9"'>
      <source src="/feature.MP4?sig=A%2Fb&amp;t=1#again">
    </video>
    <a href="/download.mp4" title="Download">Full movie</a>
    <a href="https://cdn.example.org/main.m3u8#duplicate">Same stream</a>
  `, base);
  assert.deepEqual(page.sources, [
    { type: 'mp4', label: 'Feature & credits', url: 'https://example.org/feature.MP4?sig=A%2Fb&t=1' },
    { type: 'hls', label: 'Full film', url: 'https://cdn.example.org/main.m3u8' },
    { type: 'webm', label: '720p', url: 'https://example.org/watch/film.webm' },
    { type: 'mp4', label: 'Download', url: 'https://example.org/download.mp4' }
  ]);
  assert.equal(page.sourcesBlocked, undefined);
  assert.deepEqual(page.blocks.map(block => block.text), ['Full movie', 'Same stream']);
});

test('leaves usable source information on a page with no readable text', () => {
  const page = parse('<video controls src="/film.mp4"></video>', base);
  assert.deepEqual(page.blocks, []);
  assert.deepEqual(page.sources, [{ type: 'mp4', label: 'MP4', url: 'https://example.org/film.mp4' }]);
});

test('filters ad placements, popup links, blocked wrappers and first-party ad clips', () => {
  const page = parse(`
    <div class="promo-ad"><video src="/once.mp4"></video></div>
    <section class="pop-up"><a href="/skip-1.mp4">Skip 1</a></section>
    <div class="overlay"><a href="/skip-2.webm">Skip 2</a></div>
    <a href="/skip-3.m3u8" rel="nofollow sponsored">Skip 3</a>
    <a href="https://ads.doubleclick.net/click"><video src="/skip-4.mp4"></video></a>
    <video><source src="/ads/file.mp4"><source src="https://popads.net/watch.webm">
      <source class="pre-roll" src="/skip-5.webm"><source src="/video/feature.mp4">
    </video>
    <a href="/midroll-2.mp4">Skip 6</a>
    <a href="/film-hub">More videos</a>
  `, base);
  assert.equal(page.sourcesBlocked, 9);
  assert.deepEqual(page.sources.map(item => item.url), ['https://example.org/video/feature.mp4']);
  assert.deepEqual(page.blocks, [{ type: 'link', text: 'More videos', url: 'https://example.org/film-hub' }]);
});

test('ignores script data, hidden trees, embedded players and unrelated sources', () => {
  const page = parse(`
    <script>const path = '<video src="/hidden.mp4">';</script>
    <template><video src="/template.mp4"></video></template>
    <style>body{background:url("/item.mp4")}</style>
    <iframe src="/frame.m3u8"><video src="/frame.mp4"></video></iframe>
    <div hidden><video src="hidden.mp4"></video></div>
    <video aria-hidden="true"><source src="/hidden.webm"></video>
    <audio><source src="/audio.mp4"></audio>
    <picture><source src="/image.mp4"></picture>
    <img src="/picture.webm"><source src="stray.mp4">
    <video data-src="inactive.mp4"><div><source src="nested.mp4"></div></video>
    <video data-drm="true"><source src="protected.mp4"></video>
    <video><source src="/wrong.mp4" type="image/jpeg"></video>
  `, base);
  assert.equal(page.sources, undefined);
  assert.equal(page.sourcesBlocked, undefined);
  assert.equal(parse('<video src="/text.mp4">', base, 'text/plain').sources, undefined);
});

test('validates the actual media path and rejects local, unsupported and untrusted destinations', () => {
  const values = ['javascript:foo.mp4', 'data:video/mp4,film.mp4', 'file:///tmp/a.mp4',
    'http://example.org/movie.mp4', 'https://127.1/file.mp4', '//router.local/clip.mp4',
    'https://u:pw@example.org/film.mp4', '//example.org:8080/movie.webm', 'https://movie.mp4',
    '/go?redirect=/test.mp4', 'trailer.webm.php', 'play.mpd', 'x'.repeat(2050) + '.mp4'];
  const html = values.map(src => '<video src="' + src + '"></video>').join('');
  assert.equal(parse(html, base).sources, undefined);
});

test('caps media lists and reserves room in the reply for late sources', () => {
  const videos = Array.from({ length: 60 }, (_, i) =>
    '<video title="' + '🟢'.repeat(70) + '" src="/film-' + i + '.mp4"></video>').join('');
  const short = parse(videos, base);
  assert.equal(short.sources.length, 12);
  assert.ok(short.sources.every(item => item.label.length <= 64));
  const large = parse('<p>' + '🟢'.repeat(12000) + '</p>' +
    videos.replaceAll('.mp4', '.mp4?sig=' + 'a'.repeat(1850)), base);
  assert.ok(large.blocks.length > 0);
  assert.ok(large.sources.length > 0 && large.sources.length < 12);
  assert.ok(Buffer.byteLength(JSON.stringify(large.sources)) <= 12 * 1024);
  assert.ok(Buffer.byteLength(JSON.stringify(large)) <= 48 * 1024);
});
