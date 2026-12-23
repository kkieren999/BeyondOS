const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rules = require('../browser/stream-rules.js');

const window = {};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../browser/stream-rules.js'), 'utf8'), { window });

function check(paths, expected) {
  for (const input of paths) {
    const url = new URL(input, 'https://cdn.example.org/');
    const original = url.href;
    assert.equal(rules.blocked(url), expected, input);
    assert.equal(window.StreamRules.blocked(url), expected, input);
    assert.equal(url.href, original);
  }
}

test('recognises ad-serving endpoints, pop-under scripts and ad pixels on shared hosts', () => {
  check([
    '/gampad/ads?output=vast', '/pagead/adview', '/openrtb2/auction',
    '/player/api/v2/ads/decision', '/api/adbreaks/', '/ads/serve?video=123',
    '/adserver/v1/decision', '/ads/track', '/vast', '/vmap?vid=abc',
    '/video/vast.xml', '/player/VMAP.php', '/v1/vast4.xml?token=xyz',
    '/assets/popunder.min.js', '/js/POP_UNDER.js',
    '/popunder/redirect/1', '/popup-ads.js', '/ima3.js', '/tracking/pixel.gif',
    '/video/ad_impression.gif', '/ad-pixel.png', '/ads/beacon?opaque=1'
  ], true);
});

test('distinguishes known ad media and playlist segments from adjacent content', () => {
  check([
    '/ads/main.m3u8', '/streams/Ad/master.M3U8?sig=abc', '/ad_002.ts',
    '/video/adsegment_09.m4s', '/midroll-11.mp4', '/pre-roll/video.webm',
    '/ads/12345/seg.m4s', '/post_roll.2.aac', '/ad-break-3/track.cmfa',
    '/movie/AD-POD/9.ts', '/assets/%61ds/a.m3u8', '/assets%2Fads%2Fclip.mp4',
    '/creative/adspot-2-03.m4s', '/advertisement.mp4', '/channel/ad-playlist.m3u8',
    '/video/ad_clip-002.mp4', '/pre-roll-ad-05.webm', '/ad-init.mp4'
  ], true);
});

test('keeps articles, unmarked content, signed links, queries and harmless lookalikes', () => {
  check([
    '/adventure/movie.ts', '/address.ts', '/address/adventure.m3u8',
    '/movies/ad-free.mp4', '/downloads/adjustments.webm', '/adults/film.mp4',
    '/broad-001.ts', '/nomidroll-1.m4s', '/vast-landscape.mp4', '/video/advice.ts',
    '/ads', '/news/ads/why-it-matters', '/articles/ads.html', '/wiki/VAST',
    '/news/popunder', '/about/vmap', '/assets/popup.js', '/theme/ads/logo.png',
    '/photos/pixel.gif', '/assets/pixel.png', '/search?q=/api/v1/ads',
    '/watch?target=https%3A%2F%2Fexample.org%2Fads%2Fa.ts', '/media/main.m3u8#ad-1.ts',
    '/content/segment.ts?ad=true&redirect=/gampad/ads', '/ad%xx/clip.ts',
    '/audio/description/part001.aac', '/video/playlist.m3u8', '/ad' + '1'.repeat(1800) + 'a.ts'
  ], false);
  for (const unknown of [undefined, null, {}, 'https://example.org/ads/a.mp4']) {
    assert.equal(rules.blocked(unknown), false);
  }
});
