// Local development preview. Only the browser's reader needs installed packages.
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const launcher = path.resolve(__dirname, '..', 'app');
const browser = path.resolve(__dirname, '..', 'browser');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
const maxBody = 8192;

function reply(res, status, payload) {
  const result = typeof payload === 'string' ? { returnValue: false, errorText: payload } : payload;
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(result));
}

function serveFile(name, res) {
  if (name === '/browser') return res.writeHead(308, { Location: '/browser/' }).end();
  if (name === '/browser/hls.light.min.js') {
    try {
      const file = require.resolve('hls.js/dist/hls.light.min.js');
      res.writeHead(200, { 'Content-Type': 'text/javascript' });
      return fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch { return res.writeHead(404).end(); }
  }
  const root = name.startsWith('/browser/') ? browser : launcher;
  if (root === browser) name = name.slice('/browser'.length);
  const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  const type = types[path.extname(file)];
  if (!type || !file.startsWith(root + path.sep)) return res.writeHead(404).end();
  try {
    if (!fs.realpathSync(file).startsWith(root + path.sep) || !fs.statSync(file).isFile()) {
      return res.writeHead(404).end();
    }
  } catch {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

function preview(read = url => require('../browser-service/reader.js').read(url)) {
  let active = 0;
  return http.createServer({ requestTimeout: 15000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    const { host, origin } = req.headers;
    const port = req.socket.localPort;
    const suffix = port === 80 ? '' : ':' + port;
    // A page from a different origin must never be able to use the local reader.
    if (req.socket.remoteAddress !== '127.0.0.1' ||
        (host !== '127.0.0.1' + suffix && host !== 'localhost' + suffix)) {
      return reply(res, 403, 'Loopback preview only.');
    }
    const name = req.url.split('?')[0];
    if (name !== '/browser/read') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      }
      return serveFile(name, res);
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(res, 405, 'Use POST.');
    }
    if (origin !== 'http://' + host) return reply(res, 403, 'Same-origin requests only.');
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) {
      return reply(res, 415, 'Send JSON.');
    }
    // Check streamed bytes too. Chunked requests may have no Content-Length.
    const tooLarge = () => {
      res.setHeader('Connection', 'close');
      reply(res, 413, 'Request too large.');
    };
    if (Number(req.headers['content-length']) > maxBody) return tooLarge();
    let data;
    try {
      const body = Buffer.alloc(maxBody);
      let size = 0;
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (size + chunk.length > maxBody) return tooLarge();
        size += chunk.copy(body, size);
      }
      data = JSON.parse(body.toString('utf8', 0, size));
    } catch {
      return reply(res, 400, 'Invalid JSON.');
    }
    if (typeof data?.url !== 'string' || !data.url.trim()) return reply(res, 400, 'Provide a URL.');
    if (active >= 2) return reply(res, 503, 'The reader is busy. Try again in a moment.');
    active++;
    try {
      reply(res, 200, await read(data.url));
    } catch {
      reply(res, 500, 'The preview reader is unavailable. Check that npm ci has run.');
    } finally {
      active--;
    }
  });
}

if (require.main === module) {
  const server = preview();
  server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + server.address().port;
    console.log('BeyondOS preview ' + url + '/');
    console.log('Beyond Browser preview ' + url + '/browser/');
  });
}
module.exports = preview;
