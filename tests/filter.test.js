const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const filter = require('../browser/filter.js');
const { parseHosts, combine } = require('../scripts/compile-filters.cjs');

test('domain rules match whole labels and their subdomains', () => {
  assert.ok(filter.count > 4000);
  for (const domain of ['doubleclick.net', 'GOOGLE-ANALYTICS.com.', 'a.b.doubleclick.net',
    'pixel.facebook.com', 'popads.net', 'pagead2.googlesyndication.com']) {
    assert.equal(filter.blocked(domain), true, domain);
  }
  for (const host of ['notdoubleclick.net', 'doubleclick.net.example.org', 'facebook.com',
    'en.wikipedia.org', 'google.com', 'example.org', '', undefined]) {
    assert.equal(filter.blocked(host), false, String(host));
  }
});

test('the browser and the reader service share the same rules', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../browser/filter.js'), 'utf8'), { window });
  assert.equal(window.BrowserFilter.count, filter.count);
  assert.equal(window.BrowserFilter.blocked('pixel.doubleclick.net'), true);
  assert.equal(window.BrowserFilter.blocked('example.com'), false);
});

test('the offline compiler rejects malformed names and removes redundant entries', () => {
  const list = parseHosts([
    '# Header', '127.0.0.1 localhost', '::1 localhost', '0.0.0.0 Ads.Example.org # Notes',
    '0.0.0.0 ads.example.org a.ads.example.org', '127.0.0.1 10.0.0.1',
    '127.0.0.1 bad..example.org', '127.0.0.1 *.example.org',
    '127.0.0.1 -bad.example.org', '127.0.0.1 ${code}.example.org', '127.0.0.1 com',
    '1.2.3.4 example.org'
  ].join('\n'));
  const other = parseHosts('0.0.0.0 x.ads.example.org\n0.0.0.0 tracker.example.org');
  assert.deepEqual(combine(list, other), ['ads.example.org', 'tracker.example.org']);
});
