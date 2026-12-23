const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');
const path = require('node:path');
const bundleLauncher = require('../scripts/bundle-launcher.cjs');
const app = path.join(__dirname, '..', 'app');

test('launcher package is independent of relative JS, CSS and image assets', () => {
  const html = bundleLauncher(app);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+stylesheet|<img[^>]+src="assets\//i);
  assert.doesNotMatch(html, /url\(["']?assets\//i);
  assert.match(html, /data:image\/jpeg;base64,/);
  assert.match(html, /data:font\/woff2;base64,/);
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /<main id="home" hidden>/);
  assert.match(html, /Starting launcher 0\.2\.1/);
  assert.match(html, /PalmServiceBridge/);
  assert.match(html, /default-src 'none'/);
  for (const [,text] of html.matchAll(/<(?:script|style)>([\s\S]*?)<\/(?:script|style)>/g)) {
    const hash = createHash('sha256').update(text).digest('base64');
    assert.ok(html.includes("'sha256-" + hash + "'"), 'Embedded resource should match its CSP hash');
  }
  for (const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    new Script(script);
  }
});

test('standalone computer preview does not include native service bridge', () => {
  const preview = bundleLauncher(app, true);
  assert.match(preview, /window\.TV = \{ isTV: false \}/);
  assert.doesNotMatch(preview, /PalmServiceBridge/);
});
