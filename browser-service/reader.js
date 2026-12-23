'use strict';

const { Parser } = require('htmlparser2');
const { destination, MAX_BYTES, TOO_LARGE, ReaderError, BlockedDomain } = require('./policy');
const { fetchText } = require('./transport');
const { collectSources } = require('./sources');

const ACTIVE = new Set(['script', 'iframe', 'frame', 'object', 'embed', 'dialog']);
const HIDE = new Set(['style', 'noscript', 'template', 'svg', 'canvas', 'audio',
  'video', 'select', 'textarea', 'button', 'datalist']);
const BREAK = new Set(['address', 'article', 'aside', 'blockquote', 'br', 'dd', 'div',
  'dl', 'dt', 'figcaption', 'figure', 'footer', 'header', 'hr', 'li', 'main', 'nav',
  'ol', 'p', 'pre', 'section', 'table', 'td', 'th', 'tr', 'ul']);
const AD = /(?:^|[\s_-])(?:ad|ads|advert|advertisement|adslot|adsbygoogle|sponsored|popup)(?:$|[\s_-])/i;
const BREAK_OR_OVERLAY = /(?:^|[\s_-])(?:(?:pre|mid|post)[-_]?roll|adplayer|adbreak|pop[-_]?up|popunder|interstitial|overlay|modal)(?:$|[\s_-])/i;

function promotion(attrs) {
  return AD.test(attrs.class || '') || AD.test(attrs.id || '') || AD.test(attrs['aria-label'] || '') ||
    BREAK_OR_OVERLAY.test(attrs.class || '') || BREAK_OR_OVERLAY.test(attrs.id || '') ||
    attrs['data-ad-slot'] !== undefined || attrs['data-ad'] !== undefined || /\bsponsored\b/i.test(attrs.rel || '') ||
    attrs['aria-modal'] === 'true' || attrs.role === 'dialog' || attrs.role === 'alertdialog';
}

function clean(text) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ').trim();
}

// Produce inert links only. No prefetch, and no need to send a click through
// the search engine when its HTML results already contain the destination.
function linkTarget(href, base) {
  if (!href || href.trim()[0] === '#') return null;
  try {
    const url = destination(href, base);
    if (/(^|\.)duckduckgo\.com$/.test(url.hostname) && /^\/l\/?$/.test(url.pathname)) {
      return destination(url.searchParams.get('uddg')).href;
    }
    return url.href === base ? null : url.href;
  } catch (error) {
    return error instanceof BlockedDomain ? false : null;
  }
}

function parse(html, input, type = 'text/html') {
  if (Buffer.byteLength(html) > MAX_BYTES) throw new ReaderError(TOO_LARGE);
  const base = destination(input);
  const media = collectSources(base.href, clean);
  const blocks = [];
  let title = '';
  let blocked = 0;
  let budget = 44 * 1024; // leave space for the URL, title and Luna envelope

  function add(text, heading, link) {
    if (!budget) return;
    text = clean(text);
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 900, text.length);
      if (end < text.length) {
        const space = text.slice(start, end).lastIndexOf(' ');
        if (space > 450) end = start + space;
        else if (/[\ud800-\udbff]/.test(text[end - 1])) end--;
      }
      const block = { type: link ? 'link' : heading ? 'heading' : 'text', text: text.slice(start, end) };
      if (link) block.url = link;
      const size = Buffer.byteLength(JSON.stringify(block)) + 1;
      if (blocks.length === 180 || size > budget) {
        budget = 0;
        return;
      }
      budget -= size;
      blocks.push(block);
      start = text[end] === ' ' ? end + 1 : end;
    }
  }

  if (type === 'text/plain') {
    add(html);
  } else {
    let elements = 0;
    let depth = 0;
    let hidden = 0;
    let inTitle = false;
    let heading = false;
    let inAnchor = false;
    let link = null;
    let text = '';
    function flush() {
      add(text, heading, link);
      text = '';
    }

    // Streaming parser only. Never instantiate a document, load resources or
    // pass markup, style, event attributes or actions through to the app.
    const parser = new Parser({
      onopentag(tag, attrs) {
        if (++depth > 128 || ++elements > 20000) {
          throw new ReaderError('This page is too complex for the reader.');
        }
        const advert = promotion(attrs);
        const invisible = attrs.hidden !== undefined || attrs['aria-hidden'] === 'true';
        const inactive = ACTIVE.has(tag) || invisible || tag === 'title' || (HIDE.has(tag) && tag !== 'video');
        const target = tag === 'a' && !hidden && !inactive && !advert ? linkTarget(attrs.href, base.href) : null;
        const suppressed = media.open(tag, attrs, depth, inactive, advert || target === false);
        if (hidden) return;
        const refresh = tag === 'meta' && /^refresh$/i.test(attrs['http-equiv']);
        if (ACTIVE.has(tag) || advert || refresh) {
          // Count each discarded subtree once. This is not a network request count.
          blocked++;
          hidden = depth;
        } else if (HIDE.has(tag) || invisible) {
          hidden = depth;
        } else if (tag === 'title') {
          inTitle = true;
        } else if (tag === 'a') {
          flush();
          if (target === false || suppressed) {
            // Discard the promotional label as well as the blocked destination.
            blocked++;
            hidden = depth;
          } else {
            inAnchor = true;
            link = target;
          }
        } else if (/^h[1-6]$/.test(tag)) {
          flush();
          heading = true;
        } else if (BREAK.has(tag)) {
          flush();
        }
      },
      ontext(value) {
        if (hidden) return;
        if (inTitle) {
          if (title.length < 256) title += value.slice(0, 256);
        } else if (budget) {
          text += value;
        }
      },
      onclosetag(tag) {
        media.close(depth);
        if (hidden) {
          if (hidden === depth) hidden = 0;
        } else if (tag === 'title') {
          inTitle = false;
        } else if (tag === 'a' && inAnchor) {
          flush();
          link = null;
          inAnchor = false;
        } else if (/^h[1-6]$/.test(tag)) {
          flush();
          heading = false;
        } else if (BREAK.has(tag)) {
          flush();
        }
        depth--;
      }
    });
    parser.end(html);
    flush();
  }

  title = clean(title).slice(0, 160).replace(/[\ud800-\udbff]$/, '') || base.hostname;
  return media.attach({ returnValue: true, url: base.href, title, blocks, blocked });
}

async function read(input) {
  try {
    const page = await fetchText(input);
    return parse(page.text, page.url, page.type);
  } catch (error) {
    const errorText = error instanceof ReaderError ? error.errorText : 'Could not read this page securely.';
    return { returnValue: false, errorText };
  }
}

module.exports = { parse, read };
