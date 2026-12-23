const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const dns = require('node:dns');
const https = require('node:https');
const { parse, read } = require('../browser-service/reader');
const { MAX_BYTES, publicIPv4 } = require('../browser-service/policy');

const origin = 'https://example.org/';

// Exercise the socket lookup callback with controlled answers. No requests leave the test.
function network(t, pages) {
  const calls = [];
  const sockets = [];
  t.mock.method(dns.Resolver.prototype, 'resolve4', (host, callback) => {
    const page = pages[calls.length - 1];
    if (!page.stall) callback(null, page.addresses || ['93.184.216.34']);
  });
  t.mock.method(https, 'get', (options, respond) => {
    const page = pages[calls.length];
    calls.push(options);
    const request = new EventEmitter();
    request.destroy = () => { request.destroyed = true; };
    process.nextTick(() => {
      options.lookup(options.hostname, options, (error, address, family) => {
        if (error) return request.emit('error', error);
        sockets.push({ address, family });
        const response = new EventEmitter();
        response.statusCode = page.status || 200;
        response.headers = { 'content-type': 'text/html; charset=UTF-8', ...page.headers };
        respond(response);
        for (const chunk of page.chunks || []) {
          if (!request.destroyed) response.emit('data', Buffer.from(chunk));
        }
        if (!request.destroyed) response.emit(page.aborted ? 'aborted' : 'end');
      });
    });
    return request;
  });
  return { calls, sockets };
}

test('extracts inert blocks and counts suppressed active and ad subtrees once', () => {
  const page = parse(`
    <title>A &amp; B</title><style>secret</style><script>alert('secret')</script>
    <meta http-equiv="Refresh" content="0;url=https://example.com/">
    <h2>One <em>two</em></h2><div class="top-ad"><script>secret</script>secret</div>
    <iframe src="https://example.net/">secret</iframe><dialog open>secret</dialog>
    <div hidden>secret</div><svg><text>secret</text></svg>
    <p onclick="secret()"> Normal  text. <a href="../next?q=1&amp;x=2#ignored">Next</a></p>
  `, origin + 'path/page');
  assert.deepEqual(page, {
    returnValue: true, url: origin + 'path/page', title: 'A & B', blocked: 5,
    blocks: [
      { type: 'heading', text: 'One two' },
      { type: 'text', text: 'Normal text.' },
      { type: 'link', text: 'Next', url: origin + 'next?q=1&x=2' }
    ]
  });
});

test('unwraps search results without making unsafe or blocked destinations clickable', () => {
  const links = [
    'javascript:alert(1)', 'data:text/plain,test', 'http://example.org/',
    '//sub.doubleclick.net/a', '#top', 'https://home.local/', 'https://user:pass@example.org/',
    'https://duckduckgo.com/l/?uddg=http%3A%2F%2F127.0.0.1',
    '//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Farticle&rut=tracker'
  ];
  const page = parse(links.map(href => '<a href="' + href + '">Read</a>').join(''), origin);
  assert.deepEqual(page.blocks.filter(block => block.url), [
    { type: 'link', text: 'Read', url: origin + 'article' }
  ]);
});

test('bounds extraction size and nesting even on markup with many links and UTF-8 text', () => {
  const page = parse(('<a href="/long">' + '😀'.repeat(500) + '</a>').repeat(300), origin);
  assert.ok(page.blocks.length > 0 && page.blocks.length <= 180);
  assert.ok(Buffer.byteLength(JSON.stringify(page)) < 48 * 1024);
  assert.throws(() => parse('<div>'.repeat(129), origin), /complex/);
  assert.throws(() => parse('x'.repeat(MAX_BYTES + 1), origin), /too large/);
});

test('rejects malformed targets, IP literals and ad hosts before a request', async t => {
  const { calls } = network(t, []);
  for (const url of [null, 5, [], 'not a URL', 'file:///etc/hosts', 'http://example.com/',
    'https://localhost', 'https://127.1', 'https://[::1]', 'https://[::ffff:127.0.0.1]',
    'https://0x7f000001/', 'https://2130706433', 'https://router.internal/',
    'https://user@example.org/', 'https://example.org:8080/', 'https://google-analytics.com/',
    origin + 'a'.repeat(2048)]) {
    assert.equal((await read(url)).returnValue, false);
  }
  assert.equal(calls.length, 0);
});

test('blocks special IPv4 ranges and rejects mixed DNS answers before connecting', async t => {
  for (const address of ['0.1.2.3', '10.0.0.2', '100.127.0.1', '127.0.0.1', '169.254.169.254',
    '172.31.200.1', '192.0.0.1', '192.0.2.1', '192.88.99.1', '192.168.1.1', '198.18.0.1',
    '198.51.100.1', '203.0.113.1', '224.0.0.1', '255.255.255.255', '::1']) {
    assert.equal(publicIPv4(address), false, address);
  }
  const { sockets } = network(t, [{ addresses: ['93.184.216.34', '10.0.0.1'] }]);
  assert.match((await read(origin)).errorText, /private/);
  assert.deepEqual(sockets, []);
});

test('pins DNS on each hop, sends no cookies, and never fetches subresources', async t => {
  const { calls, sockets } = network(t, [
    { status: 302, headers: { location: '/article?view=1#top', 'set-cookie': 'id=secret' } },
    { addresses: ['1.1.1.1'], chunks: [
      '<img src="/pixel"><script src="/bundle"></script><iframe src="/frame"></iframe>',
      '<p>Content</p><a href="next">Next</a>'
    ] }
  ]);
  const page = await read(origin);
  assert.equal(page.url, origin + 'article?view=1');
  assert.equal(page.blocked, 2);
  assert.equal(page.blocks[1].url, origin + 'next');
  assert.deepEqual(sockets, [{ address: '93.184.216.34', family: 4 }, { address: '1.1.1.1', family: 4 }]);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].path, '/article?view=1');
  for (const options of calls) {
    assert.equal(options.hostname, 'example.org');
    assert.equal(options.servername, options.hostname);
    assert.equal(options.agent, false);
    assert.equal(options.rejectUnauthorized, true);
    assert.doesNotMatch(JSON.stringify(options.headers), /cookie|referer|authorization/i);
  }
});

test('revalidates every redirect target and limits chains', async t => {
  const redirect = location => ({ status: 307, headers: { location } });
  const { calls } = network(t, [
    redirect('https://127.0.0.1/'), redirect('//doubleclick.net/'), redirect('http://example.org/'),
    redirect('/ads/creative.mp4'), redirect('/a'), redirect('/b'), redirect('/c'), redirect('/d')
  ]);
  for (const message of [/HTTPS/, /blocklist/, /HTTPS/, /blocklist/, /too many/]) {
    assert.match((await read(origin)).errorText, message);
  }
  assert.equal(calls.length, 8);
});

test('rejects non-text, compressed, partial and oversized responses, preserves literal plain text', async t => {
  network(t, [
    { headers: { 'content-type': 'video/mp4' } },
    { headers: { 'content-encoding': 'gzip' } },
    { aborted: true, chunks: ['partial'] },
    { headers: { 'content-length': String(MAX_BYTES + 1) } },
    { chunks: [Buffer.alloc(MAX_BYTES), 'x'] },
    { headers: { 'content-type': 'text/plain' }, chunks: ['<a href="/next">Literal</a>'] }
  ]);
  for (let i = 0; i < 5; i++) assert.equal((await read(origin)).returnValue, false);
  assert.deepEqual((await read(origin)).blocks, [{ type: 'text', text: '<a href="/next">Literal</a>' }]);
});

test('cancels a stalled DNS lookup inside the request deadline', async t => {
  network(t, [{ stall: true }]);
  const cancel = t.mock.method(dns.Resolver.prototype, 'cancel');
  let expire;
  t.mock.method(globalThis, 'setTimeout', (fn, milliseconds) => {
    assert.ok(milliseconds > 0 && milliseconds <= 8000);
    expire = fn;
  });
  const pending = read(origin);
  await new Promise(resolve => process.nextTick(resolve));
  expire();
  assert.match((await pending).errorText, /too long/);
  assert.equal(cancel.mock.callCount(), 1);
});

test('the staged Luna reader parses attributes without the modern Object.hasOwn API', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'beyond-reader-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  require('../browser-service/bundle.cjs').stageService(temp);
  const service = fs.readFileSync(path.join(temp, 'service.js'), 'utf8');
  network(t, [{ chunks: ['<p class="ad">Ad</p><a href="/article">Read</a>'] }]);
  let readPage;
  class Service {
    register(name, handler) { if (name === 'read') readPage = handler; }
  }
  vm.runInNewContext('Object.hasOwn = undefined;\n' + service, {
    require: name => name === 'webos-service' ? Service : require(name),
    Buffer, setTimeout, clearTimeout
  });
  let result;
  await readPage({ payload: { url: origin }, respond: page => { result = page; } });
  assert.equal(result.returnValue, true);
  assert.equal(result.blocked, 1);
  assert.equal(result.blocks[0].url, origin + 'article');
});
