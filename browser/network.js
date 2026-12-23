// Application-initiated navigation only. A foreign frame controls its own requests.
(function (root) {
  'use strict';
  const invalid = 'Enter a public HTTPS address without a username, password or custom port.';
  const filter = root.BrowserFilter;
  const search = 'https://html.duckduckgo.com/html/?q=';

  function address(value, allowSearch) {
    const text = String(value || '').trim();
    if (!text || text.length > 2048 || /[\x00-\x1f\x7f\\]/.test(text)) throw new Error(invalid);
    let candidate = text;
    if (!/^[a-z][a-z\d+.\-]*:/i.test(text)) {
      const looksLikeSite = /^[^\s/]+\.[^\s/]+(?:[/?#]|$)/.test(text);
      if (!looksLikeSite && (!allowSearch || /^[/#@]|^localhost(?:[/?#]|$)/i.test(text))) throw new Error(invalid);
      candidate = looksLikeSite ? 'https://' + text : search + encodeURIComponent(text);
    }
    let url;
    try { url = new URL(candidate); } catch (_) { throw new Error(invalid); }
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        host.length > 253 || url.href.length > 2048 || !/\.[a-z][a-z0-9-]*$/.test(host) ||
        /\.(local|localhost|lan|home|internal|arpa|onion|invalid)$/.test(host) ||
        !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
      throw new Error(invalid);
    }
    if (filter.blocked(host) || root.StreamRules.blocked(url)) {
      const error = new Error('Blocked ' + host + ' by the ad and tracker list.');
      error.adBlocked = true;
      throw error;
    }
    return url.href;
  }

  function read(url) {
    const body = JSON.stringify({ url: address(url, false) });
    if (typeof root.PalmServiceBridge === 'function') {
      return new Promise((resolve, reject) => {
        const bridge = new root.PalmServiceBridge();
        const timer = setTimeout(() => {
          reject(new Error('The TV reader did not respond.'));
          try { bridge.cancel(); } catch (_) { /* Request already finished. */ }
        }, 12000);
        bridge.onservicecallback = reply => {
          clearTimeout(timer);
          try { resolve(JSON.parse(reply)); }
          catch (_) { reject(new Error('The TV reader returned an unreadable reply.')); }
        };
        try { bridge.call('luna://io.github.kkieren999.beyondbrowser.reader/read', body); }
        catch (error) { clearTimeout(timer); reject(error); }
      });
    }
    if (location.protocol === 'http:' && location.hostname === '127.0.0.1') {
      return fetch('/browser/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, redirect: 'error'
      }).then(response => response.json());
    }
    return Promise.reject(new Error('This preview has no Reader service. Try Quick tour, run the local preview server or install Beyond Browser on your TV.'));
  }

  function site(url) {
    const frame = document.createElement('iframe');
    frame.title = 'Site view';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    frame.setAttribute('allow', "camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; autoplay 'none'; fullscreen 'none'");
    frame.src = address(url, false);
    return frame;
  }

  root.BeyondNetwork = { address, read, site };
})(window);
