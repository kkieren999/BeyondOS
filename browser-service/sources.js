'use strict';

const { destination, BlockedDomain } = require('./policy');

const FORMATS = { mp4: 'mp4', webm: 'webm', m3u8: 'hls' };
const MIME = {
  mp4: ['video/mp4'],
  webm: ['video/webm'],
  hls: ['application/vnd.apple.mpegurl', 'application/x-mpegurl', 'audio/mpegurl', 'audio/x-mpegurl']
};
const MEDIA_PATH = /\.(mp4|webm|m3u8)$/i;

function mediaPath(raw) {
  return raw && raw.length <= 2048 && MEDIA_PATH.test(raw.trim().split(/[?#]/, 1)[0]);
}

// Observe the existing HTML token stream. Never request media or interpret
// script text, event handlers, embedded players, styles or data-src attributes.
function collectSources(base, clean) {
  const sources = [];
  const seen = new Set();
  let blocked = 0;
  let budget = 12 * 1024 - 1; // opening bracket, then one delimiter per item
  let ignored = 0;
  let advertising = 0;
  let video = 0;
  let videoLabel = '';

  // Return true for a rejected media link so it cannot reappear as a
  // clickable Reader link. Ordinary non-media text remains a Reader concern.
  function open(tag, attrs, depth, inactive, advert) {
    const mediaLink = tag === 'a' && mediaPath(attrs.href);
    if (ignored || (video && (tag !== 'source' || depth !== video + 1))) return mediaLink;
    if (inactive || attrs['data-drm'] !== undefined || attrs['data-key-system'] !== undefined) {
      ignored = depth;
      return mediaLink;
    }
    if (!advertising && advert) advertising = depth;
    if (!mediaLink && tag !== 'video' && !(tag === 'source' && video)) return;
    const name = clean(attrs.label || attrs.title || attrs['aria-label'] || '');
    if (tag === 'video') {
      video = depth;
      videoLabel = name;
    }
    const raw = tag === 'a' ? attrs.href : attrs.src;
    if (!mediaPath(raw)) return;
    if (advertising) { blocked++; return mediaLink; }
    if (sources.length >= 12) return;

    let url;
    try {
      url = destination(raw, base);
    } catch (error) {
      if (error instanceof BlockedDomain) blocked++;
      return mediaLink;
    }
    const extension = MEDIA_PATH.exec(url.pathname);
    if (!extension || seen.has(url.href)) return;
    const type = FORMATS[extension[1].toLowerCase()];
    const mime = (attrs.type || '').split(';', 1)[0].trim().toLowerCase();
    if (mime && !MIME[type].includes(mime)) return mediaLink;
    const label = (name || videoLabel || type.toUpperCase()).slice(0, 64).replace(/[\ud800-\udbff]$/, '');
    const item = { url: url.href, type, label };
    const size = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (size > budget) return;
    budget -= size;
    seen.add(url.href);
    sources.push(item);
  }

  function close(depth) {
    if (ignored === depth) ignored = 0;
    if (advertising === depth) advertising = 0;
    if (video === depth) { video = 0; videoLabel = ''; }
  }

  function attach(reply) {
    if (sources.length) reply.sources = sources;
    if (blocked) reply.sourcesBlocked = blocked;
    // Keep late video sources on long pages. Remove only trailing reader
    // blocks, accounting for URL escaping, UTF-8 and array delimiters.
    if (sources.length) {
      let size = Buffer.byteLength(JSON.stringify(reply));
      while (size > 48 * 1024 && reply.blocks.length) {
        size -= Buffer.byteLength(JSON.stringify(reply.blocks.pop())) + (reply.blocks.length ? 1 : 0);
      }
    }
    return reply;
  }

  return { open, close, attach };
}

module.exports = { collectSources };
