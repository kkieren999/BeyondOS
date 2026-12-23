'use strict';

const dns = require('dns');
const https = require('https');
const { destination, publicIPv4, MAX_BYTES, TOO_LARGE, ReaderError } = require('./policy');

const REDIRECTS = [301, 302, 303, 307, 308];
const TIMEOUT = 'The website took too long to respond.';

function request(url, remaining) {
  return new Promise((resolve, reject) => {
    let done = false;
    let req;
    const resolver = new dns.Resolver();
    const timer = setTimeout(() => finish(new ReaderError(TIMEOUT)), remaining);

    function finish(error, page) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolver.cancel();
      if (req) req.destroy();
      if (error) reject(error);
      else resolve(page);
    }

    // One DNS lookup per hop. Pass that exact address to the socket, preserving
    // the URL hostname for the Host header, TLS SNI and certificate checks.
    function lookup(host, options, callback) {
      resolver.resolve4(host, (error, addresses) => {
        if (done) return;
        if (error || !addresses.length) return callback(error || new Error('No A record'));
        if (!addresses.every(publicIPv4)) {
          return callback(new ReaderError('The reader cannot visit private or reserved addresses.'));
        }
        callback(null, addresses[0], 4);
      });
    }

    try {
      req = https.get({
        hostname: url.hostname,
        servername: url.hostname,
        path: url.pathname + url.search,
        family: 4,
        lookup,
        rejectUnauthorized: true,
        agent: false,
        maxHeaderSize: 16384,
        headers: {
          Accept: 'text/html,text/plain;q=0.9',
          'Accept-Encoding': 'identity',
          'User-Agent': 'BeyondBrowser/0.1 (webOS TV; text reader)'
        }
      }, res => {
        res.on('error', finish);
        res.on('aborted', () => finish(new Error('Incomplete response')));
        const headers = res.headers;
        if (REDIRECTS.includes(res.statusCode) && headers.location) {
          return finish(null, { location: headers.location });
        }
        if (res.statusCode !== 200) {
          return finish(new ReaderError('The site returned HTTP ' + res.statusCode + '.'));
        }
        const type = (headers['content-type'] || '').split(';')[0].trim().toLowerCase();
        const encoding = (headers['content-encoding'] || 'identity').toLowerCase();
        if ((type !== 'text/html' && type !== 'text/plain') || encoding !== 'identity') {
          return finish(new ReaderError('The reader supports uncompressed HTML and plain text only.'));
        }
        if (Number(headers['content-length']) > MAX_BYTES) return finish(new ReaderError(TOO_LARGE));

        // One bounded buffer even when the server sends many tiny chunks.
        const buffer = Buffer.allocUnsafe(MAX_BYTES);
        let size = 0;
        res.on('data', chunk => {
          if (done) return;
          if (size + chunk.length > MAX_BYTES) return finish(new ReaderError(TOO_LARGE));
          size += chunk.copy(buffer, size);
        });
        res.on('end', () => {
          if (!done) finish(null, { text: buffer.toString('utf8', 0, size), type });
        });
      });
      req.on('error', finish);
    } catch (error) {
      finish(error);
    }
  });
}

async function fetchText(input) {
  const deadline = Date.now() + 8000;
  let url = destination(input);
  for (let hop = 0; hop <= 3; hop++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new ReaderError(TIMEOUT);
    const page = await request(url, remaining);
    if (!page.location) return { url: url.href, text: page.text, type: page.type };
    url = destination(page.location, url.href);
  }
  throw new ReaderError('The site redirected too many times.');
}

module.exports = { fetchText };
