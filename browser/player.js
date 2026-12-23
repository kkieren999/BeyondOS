// Only start a direct media request after a second, explicit user action.
// No remote HTML, scripts, autoplay, speculative source probing or player embeds.
(function (root) {
  'use strict';
  function supports(url) {
    return /\.(mp4|webm)$/i.test(new URL(url).pathname);
  }

  function show(container, input) {
    const url = root.BeyondNetwork.address(input, false);
    const source = new URL(url);
    const player = document.createElement('div');
    player.className = 'player';
    const video = document.createElement('video');
    video.preload = 'none';
    video.playsInline = true;
    video.setAttribute('aria-label', 'Direct video');
    const title = document.createElement('h1');
    title.textContent = source.pathname.split('/').pop();
    const host = document.createElement('p');
    host.textContent = 'Direct video from ' + source.hostname;
    const action = document.createElement('button');
    action.className = 'primary';
    action.textContent = 'Play video';
    const status = document.createElement('p');
    status.textContent = 'Playback connects to the media host. Redirects and ads in the file are outside the filter.';
    const overlay = document.createElement('div');
    overlay.append(host, title, action, status);
    player.append(video, overlay);
    container.appendChild(player);
    let stopped = false;
    function fail() {
      if (stopped) return;
      overlay.hidden = false;
      video.controls = false;
      status.textContent = 'This video could not play. Check the address, file format and connection.';
      action.textContent = 'Try again';
      action.disabled = false;
      action.focus();
    }
    action.onclick = () => {
      action.disabled = true;
      status.textContent = 'Opening video…';
      video.src = url;
      const start = video.play();
      if (start && start.catch) start.catch(fail);
    };
    video.onplaying = () => {
      if (stopped || overlay.hidden) return;
      overlay.hidden = true;
      video.controls = true;
      video.focus();
    };
    video.onerror = fail;
    action.focus();
    return () => {
      stopped = true;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }
  root.BeyondPlayer = { supports, show };
})(window);
