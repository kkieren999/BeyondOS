'use strict';

const { URL } = require('url');
const { isIPv4 } = require('net');
const filter = require('../browser/filter');
const rules = require('../browser/stream-rules');

class ReaderError extends Error {
  constructor(text) {
    super(text);
    // Node may append connection details to error.message on older TVs.
    this.errorText = text;
  }
}

class BlockedDomain extends ReaderError {}

const TOO_LARGE = 'This page is too large for the reader.';
const MAX_BYTES = 1024 * 1024;
const LOCAL = /\.(local|localhost|internal|lan|home|arpa|onion|invalid)$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

// Accept only DNS names, never IP literals (including non-decimal IPv4 and IPv6).
// Apply the same checks after resolving relative links and HTTP redirects.
function destination(input, base) {
  const invalid = 'Use a public HTTPS website on its standard port.';
  if (typeof input !== 'string' || input.length > 2048 || !input.trim() ||
      /[\x00-\x1f\x7f\\]/.test(input)) throw new ReaderError(invalid);
  let url;
  try {
    url = base ? new URL(input, base) : new URL(input);
  } catch (_) {
    throw new ReaderError(invalid);
  }
  url.hash = '';
  const host = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      url.href.length > 2048 || host.length > 253 || !/\.[a-z][a-z0-9-]*$/.test(host) ||
      !host.split('.').every(label => LABEL.test(label)) || LOCAL.test(host)) throw new ReaderError(invalid);
  if (filter.blocked(host) || rules.blocked(url)) {
    throw new BlockedDomain('This address is on the ad and tracker blocklist.');
  }
  return url;
}

// Only A records are used. Reject an entire answer if any address is special
// purpose (including loopback, LAN, link-local, CGNAT, documentation and multicast).
function publicIPv4(address) {
  if (!isIPv4(address)) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && ((b === 0 && (c === 0 || c === 2)) ||
      (b === 88 && c === 99) || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}

module.exports = { destination, publicIPv4, MAX_BYTES, TOO_LARGE, ReaderError, BlockedDomain };
