// The player never opens the originating website or runs third-party code.
(function (root) {
  'use strict';
  function supports(url) {
    return /\.(mp4|webm|m3u8)$/i.test(new URL(url).pathname);
  }

  function show(container, input, updateShield) {
    const url = root.BeyondNetwork.address(input, false);
    const source = new URL(url);
    const hls = /\.m3u8$/i.test(source.pathname);
    const player = document.createElement('div');
    player.className = 'player';
    const video = document.createElement('video');
    video.preload = 'none';
    video.playsInline = true;
    video.setAttribute('aria-label', 'Direct video');
    const title = document.createElement('h1');
    title.textContent = source.pathname.split('/').pop();
    const host = document.createElement('p');
    host.textContent = (hls ? 'Protected HLS' : 'Direct video') + '  ·  ' + source.hostname;
    const action = document.createElement('button');
    action.className = 'primary';
    action.textContent = 'Play video';
    const status = document.createElement('p');
    status.textContent = hls
      ? 'The player checks each request and removes marked ad breaks. Only public, unencrypted on-demand streams are supported.'
      : 'No site scripts or pop-ups. The file can still contain ads and the media host can redirect playback.';
    const overlay = document.createElement('div');
    overlay.append(host, title, action, status);
    player.append(video, overlay);
    container.appendChild(player);
    let detach;
    let attempt = 0;
    function clear() {
      attempt++;
      video.onerror = video.onplaying = null;
      if (detach) { detach(); detach = null; }
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    action.onclick = () => {
      const id = ++attempt;
      action.disabled = true;
      status.textContent = hls ? 'Checking playlist…' : 'Opening video…';
      updateShield(hls ? 'Protected HLS' : 'Video');
      function fail(reason) {
        if (id !== attempt) return;
        clear();
        overlay.hidden = false;
        video.controls = false;
        status.textContent = reason || 'This video could not play. Check the address, format and connection.';
        action.textContent = 'Try again';
        action.disabled = false;
        action.focus();
      }
      video.onerror = () => fail();
      video.onplaying = () => {
        if (id !== attempt || overlay.hidden) return;
        overlay.hidden = true;
        video.controls = true;
        video.focus();
      };
      try {
        if (hls) {
          detach = root.BeyondStream.attach(video, url, result => {
            if (id !== attempt) return;
            const n = result.removed;
            updateShield(n ? n + ' segment' + (n === 1 ? '' : 's') + ' skipped' : 'Protected HLS');
          }, fail);
        } else video.src = url;
        const start = video.play();
        if (start && start.catch) start.catch(() => fail());
      } catch (error) { fail(error.message); }
    };
    action.focus();
    return clear;
  }
  root.BeyondPlayer = { supports, show };
})(window);
