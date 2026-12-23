const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const preview = require('../scripts/preview.cjs');

async function start(t, read) {
  const server = preview(read);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { port } = server.address();
  const origin = 'http://127.0.0.1:' + port;
  function request(path, method = 'GET', headers = {}, body) {
    return new Promise((resolve, reject) => {
      const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, res => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      if (Array.isArray(body)) {
        for (const chunk of body) req.write(chunk);
        req.end();
      } else req.end(body);
    });
  }
  const post = (body, extra) => request('/browser/read', 'POST',
    { origin, 'content-type': 'application/json', ...extra }, body);
  return { request, post };
}

test('launcher and browser serve separate local app roots', async t => {
  const { request } = await start(t);
  assert.match((await request('/')).text, /<title>BeyondOS<\/title>/);
  assert.equal((await request('/browser')).headers.location, '/browser/');
  assert.match((await request('/browser/?preview')).text, /<title>Beyond Browser<\/title>/);
  assert.equal((await request('/browser/filter.js', 'HEAD')).headers['content-type'], 'text/javascript');
  assert.equal((await request('/browser/../app/index.html')).status, 404);
  assert.equal((await request('/../browser/index.html')).status, 404);
  assert.equal((await request('/browser-service/reader.js')).status, 404);
  assert.equal((await request('/', 'POST')).status, 405);
  assert.equal((await request('/', 'GET', { host: 'example.org' })).status, 403);
});

test('only bounded, same-origin JSON posts reach the reader', async t => {
  const calls = [];
  const result = { returnValue: true, title: 'Page', blocks: [] };
  const { request, post } = await start(t, async url => { calls.push(url); return result; });
  const body = JSON.stringify({ url: 'https://example.org/article' });
  assert.equal((await request('/browser/read')).status, 405);
  assert.equal((await request('/browser/read', 'POST', { 'content-type': 'application/json' }, body)).status, 403);
  assert.equal((await post(body, { origin: 'null' })).status, 403);
  assert.equal((await post(body, { origin: 'https://example.org' })).status, 403);
  assert.equal((await post(body, { host: 'example.org', origin: 'http://example.org' })).status, 403);
  assert.equal((await post(body, { 'content-type': 'text/plain' })).status, 415);
  for (const invalid of ['{', 'null', '{"url":42}', '{"url":" "}']) {
    assert.equal((await post(invalid)).status, 400);
  }
  assert.equal((await post(' '.repeat(8192) + body)).status, 413);
  assert.equal((await post([' '.repeat(4000), ' '.repeat(4192), body])).status, 413);
  assert.deepEqual(calls, []);

  const ok = await post(body, { 'content-type': 'application/json; charset=UTF-8' });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['cache-control'], 'no-store');
  assert.match(ok.headers['content-type'], /^application\/json/);
  assert.deepEqual(JSON.parse(ok.text), result);
  assert.deepEqual(calls, ['https://example.org/article']);
});

test('preview uses the same reader policy as the device', async t => {
  const { post } = await start(t);
  const response = await post(JSON.stringify({ url: 'https://127.0.0.1/' }));
  assert.equal(response.status, 200);
  const result = JSON.parse(response.text);
  assert.equal(result.returnValue, false);
  assert.match(result.errorText, /public HTTPS/);
});
