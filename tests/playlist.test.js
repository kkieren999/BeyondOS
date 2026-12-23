const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { filter } = require('../browser/playlist');
const hostRules = require('../browser/filter');
const pathRules = require('../browser/stream-rules');

const base = 'https://media.example.org/movie/stream.m3u8?token=private';
const header = '#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-TARGETDURATION:8\n#EXT-X-PLAYLIST-TYPE:VOD';
const segment = (name, label = '') => '#EXTINF:6.125,' + label + '\n' + name;
const vod = (...parts) => [header, ...parts, '#EXT-X-ENDLIST', ''].join('\n');
const first = segment('one.ts?keep=%2B&v=1', 'Opening');
const last = segment('two.ts', 'Final scene');
const ad = segment('https://ads.doubleclick.net/creative.ts');
const splice = '#EXT-X-DISCONTINUITY';
const out = '#EXT-X-CUE-OUT:12.25';
const back = '#EXT-X-CUE-IN';

function permitted(href) {
  const url = new URL(href);
  return !hostRules.blocked(url.hostname) && !pathRules.blocked(url);
}

test('paired ad breaks remove same-host clips even when mixed with discontinuities and URL matches', () => {
  const start = '#EXT-X-PROGRAM-DATE-TIME:2025-09-07T09:00:00Z';
  const end = '#EXT-X-PROGRAM-DATE-TIME:2025-09-07T09:00:19Z';
  const text = vod(start, first, '#EXT-OATCLS-SCTE35:marker', '#EXT-X-ASSET:CAID=example', out,
    splice, ad, '#EXT-X-CUE-OUT-CONT:ElapsedTime=6.125,Duration=12.25', splice,
    segment('two-b.ts', 'Should disappear'), splice, back, end, last);
  assert.deepEqual(filter(text, base, permitted), {
    text: vod(start, first, splice, end, last), removed: 2, breaks: 1
  });
});

test('only joins need discontinuities, and existing non-ad timeline changes remain intact', () => {
  const ordinary = segment('../scene.ts');
  const text = vod(segment('../preroll.mp4'), first, ad, segment('/ads/004.ts'),
    ordinary, splice, last, out, segment('outro.ts'), back).replace(/\n/g, '\r\n');
  const seen = [];
  const result = filter(text, base, url => { seen.push(url); return permitted(url); });
  assert.equal(seen[0], 'https://media.example.org/preroll.mp4');
  assert.equal(seen[1], 'https://media.example.org/movie/one.ts?keep=%2B&v=1');
  assert.equal(seen.length, 7);
  assert.deepEqual(result, {
    text: vod(first, splice, ordinary, splice, last).replace(/\n/g, '\r\n'), removed: 4, breaks: 3
  });
});

test('a shared fMP4 init file and media metadata survive pre-roll removal', () => {
  const map = '#EXT-X-MAP:URI="init.mp4"';
  const sequence = '#EXT-X-MEDIA-SEQUENCE:200';
  const scene = segment('clip.m4s');
  const text = vod(sequence, map, '#EXT-X-CUE-OUT:DURATION=12.25',
    segment('001.m4s'), '#EXT-X-CUE-OUT-CONT:6.125/12.25', segment('002.m4s'), back, scene);
  assert.deepEqual(filter(text, base, permitted), {
    text: vod(sequence, map, scene), removed: 2, breaks: 1
  });
});

test('all six-clip cut patterns retain allowed clips once and in order', () => {
  // Exhaustive masks include adjacent and disjoint URL matches, pre- and post-rolls.
  for (let mask = 0; mask < 63; mask++) {
    const input = [];
    const expected = [];
    let breaks = 0;
    for (let i = 0; i < 6; i++) {
      const denied = mask & (1 << i);
      const previousDenied = i > 0 && (mask & (1 << (i - 1)));
      const clip = segment((denied ? '/ads/' : '/watch/') + i + '.ts');
      input.push(clip);
      if (denied) {
        if (!previousDenied) breaks++;
      } else {
        if (expected.length && previousDenied) expected.push(splice);
        expected.push(clip);
      }
    }
    const result = filter(vod(...input), base, permitted);
    assert.equal(result.text, vod(...expected));
    assert.equal(result.breaks, breaks);
    assert.equal(result.removed, mask.toString(2).replace(/0/g, '').length);
  }
});

test('no ad heuristics from discontinuities, comments or titles, no change to variant addresses', () => {
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\nrelative.m3u8\n';
  assert.deepEqual(filter(master, base, () => assert.fail('master URI treated as a segment')),
    { text: master, removed: 0, breaks: 0 });
  const ordinary = vod('# A note', segment('video.ts', 'Advertisers'), splice, last);
  const live = ordinary.replace('#EXT-X-ENDLIST\n', '');
  for (const text of [ordinary, live, vod('#EXT-X-KEY:METHOD=NONE', first)]) {
    assert.deepEqual(filter(text, base, permitted), { text, removed: 0, breaks: 0 });
  }
});

test('unbalanced, empty or overlapping cue markers return no partially filtered text', () => {
  for (const text of [
    vod(first, out, last), vod(first, back, last), vod(out, back, last),
    vod(out, first, out, ad, back, last), vod(first, '#EXT-X-CUE-OUT-CONT:1/20', last),
    vod(first, '#EXTINF:1,', out, 'movie.ts', back), vod(first, out, last, '#EXT-X-CUE-IN:broken')
  ]) assert.throws(() => filter(text, base, permitted), /cannot be filtered/);
});

test('a required cut is refused if segment state may be shared or the playlist is incomplete', () => {
  for (const tag of [
    '#EXT-X-KEY:METHOD=AES-128,URI="key"', '#EXT-X-BYTERANGE:100@50',
    '#EXT-X-PLAYLIST-TYPE:EVENT', '#EXT-X-SKIP:SKIPPED-SEGMENTS=10',
    '#EXT-X-PART:DURATION=1,URI="partial.m4s"', '#EXT-X-DATERANGE:ID="timeline"',
    '#EXT-X-MAP:URI="init.mp4",BYTERANGE="100@10"', '#EXT-X-UNKNOWN'
  ]) assert.throws(() => filter(vod(tag, first, ad), base, permitted), /cannot be filtered/);
  for (const text of [
    vod(first, ad).replace('#EXT-X-ENDLIST', ''), vod(ad), vod(first, ad, '#EXTINF:3,'),
    vod(first, ad).replace('#EXT-X-TARGETDURATION:8', ''), vod('#EXT-X-TARGETDURATION:8', first, ad),
    vod(ad, '#EXT-X-MAP:URI="init2.mp4"', last), vod(first, 'unpaired.ts', ad),
    vod(first, '#EXT-X-ENDLIST', ad), vod(first, '#EXT-X-STREAM-INF:BANDWIDTH=2', ad)
  ]) assert.throws(() => filter(text, base, permitted), /cannot be filtered/);
});

test('errors from URL policy stop playback even for clips inside a cue', () => {
  const failure = new Error('Disallowed target');
  const text = vod(first, out, ad, back, last);
  assert.throws(() => filter(text, base, url => {
    if (url.includes('doubleclick')) throw failure;
    return true;
  }), error => error === failure);
  assert.throws(() => filter(text, base, () => undefined));
  for (const bad of ['not HLS', vod('x'.repeat(16385)), vod('\n'.repeat(65536)),
    vod(first, '\0', last), vod('y'.repeat(1024 * 1024))]) assert.throws(() => filter(bad, base, permitted));
});

test('the browser export uses the same transform as CommonJS', () => {
  const window = { URL };
  vm.runInNewContext(fs.readFileSync(require.resolve('../browser/playlist.js'), 'utf8'), { window });
  const text = vod(first, ad, last);
  assert.equal(window.BeyondPlaylist.filter(text, base, permitted).text, vod(first, splice, last));
});
