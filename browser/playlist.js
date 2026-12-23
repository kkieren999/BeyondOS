// Complete, unencrypted HLS media playlists only. The loader must independently
// validate every request, including child playlists, initialisation files and media.
(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('url').URL);
  else root.BeyondPlaylist = factory(root.URL || URL);
})(typeof window !== 'undefined' ? window : this, function (URL) {
  'use strict';

  const HEADER = /^#EXT-X-(?:(?:VERSION|TARGETDURATION|MEDIA-SEQUENCE|DISCONTINUITY-SEQUENCE):\d+|INDEPENDENT-SEGMENTS|PLAYLIST-TYPE:VOD)$/;
  const METADATA = /^#EXT-X-(?:PROGRAM-DATE-TIME:.+|DISCONTINUITY|GAP)$/;
  const CUE_OUT = /^#EXT-X-CUE-OUT(?::(?:DURATION=)?\d+(?:\.\d+)?)?$/;
  const CUE_CONT = /^#EXT-X-CUE-OUT-CONT(?::.+)?$/;
  const DISCONTINUITY = '#EXT-X-DISCONTINUITY';

  function invalid() {
    throw new Error('This playlist cannot be filtered safely.');
  }

  function filter(text, baseURL, allow) {
    if (typeof text !== 'string' || text.length > 1024 * 1024 || typeof allow !== 'function' ||
        !/^#EXTM3U\r?\n/.test(text) || /[\x00-\x09\x0b\x0c\x0e-\x1f\x7f]|\r(?!\n)/.test(text)) invalid();

    const unchanged = { text, removed: 0, breaks: 0 };
    // Variant playlists contain playlist addresses, never media segments.
    if (/^#EXT-X-(?:STREAM-INF|I-FRAME-STREAM-INF|MEDIA):/m.test(text)) {
      if (/^#EXTINF:/m.test(text)) invalid();
      return unchanged;
    }

    const lines = text.split(/\r?\n/, 65537);
    if (lines.length > 65536) invalid();
    const output = ['#EXTM3U'];
    const headers = new Set();
    let pending = [];
    let segments = 0;
    let removed = 0;
    let breaks = 0;
    let cutting = false;
    let duration = false;
    let cueStart = -1;
    let ended = false;
    let unsupported = false;
    let initialMap = false;

    for (let n = 1; n < lines.length; n++) {
      const line = lines[n];
      if (line.length > 16384 || line.trim() !== line) invalid();
      if (!line || (line[0] === '#' && !line.startsWith('#EXT'))) {
        pending.push(line);
        continue;
      }
      if (ended) invalid();
      if (line === '#EXT-X-ENDLIST') {
        if (duration || cueStart !== -1 || pending.some(tag => tag.startsWith('#EXT'))) invalid();
        ended = true;
        pending.push(line);
      } else if (HEADER.test(line)) {
        const tag = line.split(':', 1)[0];
        if (headers.has(tag) || segments || duration || cueStart !== -1) unsupported = true;
        headers.add(tag);
        output.push(line);
      } else if (line.startsWith('#EXT-X-MAP:')) {
        // A single shared init file applies to the first retained segment too.
        if (initialMap || segments || duration || cueStart !== -1 || line.includes('BYTERANGE=')) unsupported = true;
        initialMap = true;
        output.push(line);
      } else if (CUE_OUT.test(line)) {
        if (cueStart !== -1 || duration) invalid();
        cueStart = segments;
      } else if (CUE_CONT.test(line)) {
        if (cueStart === -1 || cueStart === segments || duration) invalid();
      } else if (line === '#EXT-X-CUE-IN') {
        if (cueStart === -1 || cueStart === segments || duration) invalid();
        cueStart = -1;
      } else if (line.startsWith('#EXT-X-CUE-')) {
        invalid();
      } else if (/^#(?:EXT-OATCLS-SCTE35|EXT-X-ASSET):/.test(line)) {
        // These cue descriptors have no playback role once the break is gone.
        continue;
      } else if (METADATA.test(line)) {
        pending.push(line);
      } else if (line.startsWith('#EXTINF:')) {
        if (duration || !/^#EXTINF:\d+(?:\.\d+)?,/.test(line)) invalid();
        duration = true;
        pending.push(line);
      } else if (line[0] === '#') {
        // Unknown or stateful tags (key, byte range, delta updates, alternative
        // timelines, etc.) may change how later addresses must be interpreted.
        unsupported = true;
      } else {
        if (!duration) invalid();
        const permitted = allow(new URL(line, baseURL).href);
        if (typeof permitted !== 'boolean') invalid();
        if (!permitted || cueStart !== -1) {
          if (!cutting) breaks++;
          cutting = true;
          removed++;
        } else {
          if (cutting && segments > removed && !pending.includes(DISCONTINUITY)) output.push(DISCONTINUITY);
          for (const tag of pending) output.push(tag);
          output.push(line);
          cutting = false;
        }
        pending = [];
        duration = false;
        segments++;
      }
    }

    // Nothing is handed back until all boundaries are known. Never guess how
    // far an unpaired CUE-OUT extends, or retry with an unfiltered manifest.
    if (duration || cueStart !== -1 || !segments) invalid();
    if (!removed) return unchanged;
    if (!ended || unsupported || removed === segments || !headers.has('#EXT-X-TARGETDURATION')) invalid();
    for (const tag of pending) output.push(tag);
    return { text: output.join(text.includes('\r\n') ? '\r\n' : '\n'), removed, breaks };
  }

  return { filter };
});
