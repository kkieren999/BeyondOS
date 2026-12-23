(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const network = window.BeyondNetwork;
  const onTV = typeof window.PalmServiceBridge === 'function';
  const storageKey = 'beyond.browser.bookmarks.1';
  const shortcuts = [
    ['Wikipedia', 'wiki', 'W', 'https://en.wikipedia.org/wiki/Main_Page'],
    ['Archive', 'archive', 'Landmark', 'https://archive.org/'],
    ['Gutenberg', 'books', 'BookOpen', 'https://www.gutenberg.org/'],
    ['NASA', 'space', 'Orbit', 'https://www.nasa.gov/']
  ];
  let bookmarks = [];
  let visits = [];
  let stack = [];
  let position = -1;
  let mode = 'Reader';
  let generation = 0;
  let noticeTimer;
  let previousFocus;
  let stopVideo;

  function element(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function icon(name) {
    const node = element('i', '', 'icon i-' + name);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function button(label, action, cls) {
    const node = element('button', label, cls);
    node.onclick = action;
    return node;
  }

  function tell(message) {
    clearTimeout(noticeTimer);
    $('notice').textContent = message;
    $('notice').hidden = false;
    noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 3600);
  }

  function tick() {
    const now = new Date();
    const h = now.getHours();
    $('time').textContent = (h % 12 || 12) + ':' + String(now.getMinutes()).padStart(2, '0');
    $('period').textContent = h < 12 ? 'AM' : 'PM';
    $('date').textContent = now.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function loadBookmarks() {
    try {
      const entries = JSON.parse(localStorage.getItem(storageKey));
      if (!Array.isArray(entries)) return;
      for (const entry of entries.slice(0, 50)) {
        try {
          const url = network.address(entry.url, false);
          bookmarks.push({ url, name: String(entry.name || new URL(url).hostname).slice(0, 72) });
        } catch (_) { /* Skip expired rules and malformed entries. */ }
      }
    } catch (_) { /* Storage may be disabled by the TV. */ }
  }

  function setBookmarks(list) {
    if (list.length > 50) { tell('Remove a bookmark to make room for another.'); return false; }
    bookmarks = list;
    try {
      localStorage.setItem(storageKey, JSON.stringify(list));
      tell('Bookmarks updated');
    } catch (_) { tell('Storage unavailable. Changes will last for this session.'); }
    renderShortcuts();
    updateSave();
    return true;
  }

  function renderShortcuts() {
    const nav = $('shortcuts');
    nav.textContent = '';
    const pins = bookmarks.slice(0, 2).map(entry => [entry.name, 'pinned', 'Bookmark', entry.url]);
    shortcuts.concat(pins, [['Add', 'add', 'Plus']]).forEach(([name, style, glyph, url]) => {
      const open = url ? () => navigate(url) : addBookmark;
      const tile = button('', open, 'tile');
      tile.setAttribute('aria-label', name);
      tile.title = url || 'Add a bookmark';
      const art = element('span', '', style);
      if (glyph === 'W') art.textContent = glyph;
      else art.appendChild(icon(glyph));
      tile.append(art, element('small', name));
      nav.appendChild(tile);
    });
  }

  function panel(title) {
    if ($('overlay').hidden) previousFocus = document.activeElement;
    $('panelTitle').textContent = title;
    $('panel').textContent = '';
    $('overlay').hidden = false;
    $('panel').scrollTop = 0;
    return $('panel');
  }

  function closePanel() {
    $('overlay').hidden = true;
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
    else ($('viewer').hidden ? $('query') : $('homeButton')).focus();
  }

  function option(label, detail, glyph, action, cls) {
    const item = button('', action, 'item ' + (cls || ''));
    const title = element('span', label);
    if (detail) title.appendChild(element('small', detail));
    item.append(icon(glyph), title);
    return item;
  }

  function showList(saved) {
    const entries = saved ? bookmarks : visits;
    const box = panel(saved ? 'Bookmarks' : 'History');
    box.appendChild(element('p', saved ? 'The two most recent bookmarks appear on your home screen.' :
      'Only addresses opened from Beyond Browser appear here. History clears when the app closes.'));
    if (!entries.length) box.appendChild(element('p', saved ? 'No bookmarks yet.' : 'No recent visits.'));
    if (saved) box.appendChild(option('Add bookmark', '', 'Plus', addBookmark));
    else if (entries.length) box.appendChild(option('Clear history', '', 'Trash2', () => {
      visits = []; stack = []; position = -1;
      showList(false);
    }));
    entries.forEach(entry => {
      const row = element('div', '', 'row');
      row.appendChild(option(entry.name, entry.url, saved ? 'Bookmark' : 'History', () => {
        closePanel();
        navigate(entry.url);
      }));
      if (saved) {
        const remove = button('', () => {
          setBookmarks(bookmarks.filter(item => item.url !== entry.url));
          showList(true);
        }, 'remove');
        remove.setAttribute('aria-label', 'Delete ' + entry.name);
        remove.appendChild(icon('Trash2'));
        row.appendChild(remove);
      }
      box.appendChild(row);
    });
    (box.querySelector('button') || $('close')).focus();
  }

  function addBookmark() {
    const box = panel('Add bookmark');
    const name = element('input');
    const address = element('input');
    name.placeholder = 'Name (optional)';
    name.maxLength = 72;
    address.placeholder = 'Website address';
    address.maxLength = 2048;
    [address, name].forEach(input => {
      input.setAttribute('aria-label', input.placeholder);
      input.autocomplete = 'off';
      input.spellcheck = false;
    });
    const save = () => {
      try {
        const url = network.address(address.value, false);
        const item = { name: name.value.trim() || new URL(url).hostname, url };
        if (setBookmarks([item].concat(bookmarks.filter(entry => entry.url !== url)))) closePanel();
      } catch (error) { tell(error.message); }
    };
    box.append(address, name, button('Save bookmark', save, 'primary'));
    address.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.focus(); } };
    name.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } };
    address.focus();
  }

  function updateSave() {
    const entry = stack[position];
    const saved = !!entry && bookmarks.some(item => item.url === entry.url);
    $('save').classList.toggle('active', saved);
    $('save').setAttribute('aria-label', saved ? 'Remove bookmark' : 'Bookmark page');
    $('save').setAttribute('aria-pressed', String(saved));
    $('save').textContent = '';
    $('save').appendChild(icon(saved ? 'BookMarked' : 'Bookmark'));
  }

  function toggleBookmark() {
    const entry = stack[position];
    if (!entry || !entry.url) return;
    const others = bookmarks.filter(item => item.url !== entry.url);
    if (others.length === bookmarks.length) others.unshift({ name: entry.name.slice(0, 72), url: entry.url });
    setBookmarks(others);
  }

  function setMode(next) {
    mode = next;
    for (const node of document.querySelectorAll('.mode')) {
      node.querySelector('span').textContent = next;
      node.classList.toggle('site', next === 'Site view');
      node.querySelector('i').className = 'icon i-' + (next === 'Reader' ? 'ShieldCheck' : 'Globe');
    }
  }

  function protection() {
    const box = panel('Browsing protection');
    const count = window.BrowserFilter.count.toLocaleString('en-AU');
    box.appendChild(element('p', 'Beyond checks ' + count +
      ' ad and tracker domains and known advertising paths. Both views block new windows.'));
    function choose(next) {
      closePanel();
      if (mode === next) return;
      const entry = stack[position];
      if (entry && entry.url) navigate(entry.url, next);
      else { setMode(next); $('query').focus(); }
    }
    box.append(
      option('Reader', 'Removes site scripts and overlays. Opens supported videos in a separate player that filters HLS ad breaks.',
        'ShieldCheck', () => choose('Reader'), 'view'),
      option('Site view', 'Runs site scripts. Ads, tracking, redirects and overlays can appear inside the page. Some sites and players refuse to load.',
        'Globe', () => choose('Site view'), 'view'),
      element('p', 'Site view shows the address you opened. Links inside the page can lead elsewhere. Avoid entering passwords or payment details.')
    );
    box.querySelectorAll('.item')[mode === 'Reader' ? 0 : 1].focus();
  }

  function clearPage() {
    if (stopVideo) { stopVideo(); stopVideo = null; }
    $('content').textContent = '';
  }

  function goHome() {
    generation++;
    stack = [];
    position = -1;
    $('viewer').hidden = true;
    clearPage();
    $('home').hidden = false;
    $('query').value = '';
    setMode('Reader');
    $('query').focus();
  }

  function navigate(value, next, search) {
    let url;
    try { url = network.address(value, search); }
    catch (error) { tell(error.message); return; }
    push({ url, name: new URL(url).hostname, mode: next || mode });
  }

  function push(entry) {
    stack = stack.slice(0, position + 1);
    stack.push(entry);
    if (stack.length > 50) stack.shift();
    position = stack.length - 1;
    display();
  }

  function move(delta) {
    if (position + delta < 0) { goHome(); return; }
    if (position + delta >= stack.length) return;
    position += delta;
    display();
  }

  function remember(entry) {
    visits = [entry].concat(visits.filter(item => item.url !== entry.url)).slice(0, 50);
  }

  function article(about, title) {
    const content = $('content');
    content.textContent = '';
    const currentArticle = element('article');
    currentArticle.tabIndex = -1;
    currentArticle.append(element('div', about, 'eyebrow'), element('h1', title));
    content.appendChild(currentArticle);
    content.scrollTop = 0;
    return currentArticle;
  }

  function tour() {
    const box = article('BEYOND BROWSER   /   QUICK TOUR', 'A quieter way to browse');
    box.append(
      element('p', 'Type a website address or search with DuckDuckGo. Bookmarks stay on this device. Open History to revisit an address during this session.'),
      element('h2', 'Reader opens first'),
      element('p', 'Reader displays text, links and published video sources. It skips site scripts, embedded players and many ads. Some promotions can still appear as text.'),
      element('h2', 'Watch a direct video'),
      element('p', 'Choose a video in Reader or enter an HTTPS link ending in .mp4, .webm or .m3u8. Press Play video. Protected HLS checks requests and skips marked ad breaks in supported on-demand playlists.'),
      element('h2', 'For interactive pages'),
      element('p', 'Choose Site view from the shield menu. A website can load its own ads there, but it cannot open a separate window. Use the pointer to return to the toolbar. Home restores Reader.'),
      element('h2', 'Try the local filter'),
      element('p', 'Select the test below. The browser will check an advertising domain and stop before connecting.'),
      button('Test the blocklist', () => {
        try {
          network.address('https://doubleclick.net/', false);
          tell('The test domain was missing from the list. No connection was made.');
        } catch (error) { tell(error.message); }
      }, 'primary'),
      button('Go home', goHome, 'primary')
    );
  }

  function sourcesFor(reply) {
    if (!Array.isArray(reply.sources)) return [];
    const sources = [];
    for (const item of reply.sources.slice(0, 12)) {
      try {
        const url = network.address(item.url, false);
        if (!window.BeyondPlayer.supports(url) || sources.some(source => source.url === url)) continue;
        const path = new URL(url).pathname;
        const format = /\.m3u8$/i.test(path) ? 'HLS' : path.split('.').pop().toUpperCase();
        const name = String(item.label || '').slice(0, 64);
        sources.push({ url, format, name: name && name !== format ? name : path.split('/').pop() });
      } catch (_) { /* Discard malformed or blocked entries from the service. */ }
    }
    return sources;
  }

  function showSources(box, sources, excluded) {
    const group = element('div', '', 'streams');
    const label = element('div', '', 'streamTitle');
    label.append(icon('ShieldCheck'), element('strong', 'Protected playback'));
    if (Number.isInteger(excluded) && excluded > 0) {
      label.append(element('small', excluded + (excluded === 1 ? ' source hidden' : ' sources hidden')));
    }
    group.appendChild(label);
    for (const source of sources) {
      const card = button('', () => navigate(source.url, 'Reader'), 'streamCard');
      const title = element('span', source.name);
      title.appendChild(element('small', new URL(source.url).hostname));
      card.append(element('strong', source.format), title, icon('ChevronRight'));
      group.appendChild(card);
    }
    box.appendChild(group);
  }

  async function loadReader(entry, token) {
    article('READER', 'Opening ' + entry.name + '…');
    try {
      const reply = await network.read(entry.url);
      if (token !== generation) return;
      if (!reply || !reply.returnValue) throw new Error((reply && reply.errorText) || 'Reader is unavailable.');
      const sources = sourcesFor(reply);
      const blocks = Array.isArray(reply.blocks) ? reply.blocks : [];
      if (!blocks.length && !sources.length) throw new Error('No readable text or direct videos found. This page may need its own player.');
      entry.url = network.address(reply.url, false);
      entry.name = reply.title || new URL(entry.url).hostname;
      remember(entry);
      $('address').value = entry.url;
      updateSave();
      const summary = reply.blocked ? '  ·  ' + reply.blocked +
        (reply.blocked === 1 ? ' page element removed' : ' page elements removed') : '';
      const box = article(new URL(entry.url).hostname + summary, entry.name);
      if (sources.length) showSources(box, sources, reply.sourcesBlocked);
      blocks.forEach(block => {
        if (block.type === 'link') {
          try {
            const target = network.address(block.url, false);
            if (sources.some(source => source.url === target)) return;
            const link = button(block.text, () => navigate(target), 'link');
            link.title = target;
            box.appendChild(link);
          } catch (_) { /* Ignore any disallowed link, even in a malformed reply. */ }
        } else {
          box.appendChild(element(block.type === 'heading' ? 'h2' : 'p', block.text));
        }
      });
    } catch (error) {
      if (token !== generation) return;
      const box = article('READER', 'Couldn’t open this page');
      box.append(element('p', error.message), button('View options', protection, 'primary'), button('Go home', goHome, 'primary'));
    }
  }

  function display() {
    const token = ++generation;
    const entry = stack[position];
    setMode(entry.mode);
    $('change').classList.remove('playing');
    $('home').hidden = true;
    $('viewer').hidden = false;
    clearPage();
    $('notice').hidden = true;
    $('address').value = entry.url || '';
    $('address').placeholder = 'Search or enter a web address';
    $('requested').hidden = mode !== 'Site view';
    $('forward').disabled = position === stack.length - 1;
    $('save').disabled = $('reload').disabled = $('change').disabled = !entry.url;
    $('back').focus();
    updateSave();
    if (!entry.url) { tour(); return; }
    remember(entry);
    if (window.BeyondPlayer.supports(entry.url)) {
      $('change').disabled = true;
      $('change').classList.add('playing');
      $('change').querySelector('i').className = 'icon i-ShieldCheck';
      const update = text => { if (token === generation) $('change').querySelector('span').textContent = text; };
      update(/\.m3u8$/i.test(new URL(entry.url).pathname) ? 'Protected HLS' : 'Video');
      $('requested').hidden = false;
      stopVideo = window.BeyondPlayer.show($('content'), entry.url, update);
    } else if (mode === 'Reader') loadReader(entry, token);
    else $('content').appendChild(network.site(entry.url));
  }

  function back() {
    if (!$('overlay').hidden) closePanel();
    else if (!$('viewer').hidden) move(-1);
    else if (onTV && typeof window.close === 'function') window.close();
  }

  function bindAddress(input, go) {
    // On TV, moving to the address bar should not immediately summon the keyboard.
    const submit = () => {
      if (!input.value.trim()) { input.readOnly = false; input.focus(); return; }
      navigate(input.value, mode, true);
    };
    input.readOnly = onTV;
    input.onclick = () => { input.readOnly = false; };
    input.onblur = () => { input.readOnly = onTV; };
    input.onkeydown = event => {
      if ((event.key === 'Enter' || event.keyCode === 13) && !event.isComposing) {
        event.preventDefault();
        if (input.readOnly) { input.blur(); input.readOnly = false; input.focus(); input.select(); }
        else submit();
      }
    };
    go.onclick = submit;
  }

  function directional(event) {
    if (event.defaultPrevented || event.isComposing) return;
    const key = event.key;
    const source = document.activeElement;
    if (key === 'Escape' || event.keyCode === 461) {
      event.preventDefault();
      if (onTV && source.tagName === 'INPUT' && !source.readOnly && $('overlay').hidden) {
        source.readOnly = true;
      } else back();
      return;
    }
    if (source.tagName === 'VIDEO' && key !== 'ArrowUp') return;
    const modal = !$('overlay').hidden;
    const root = modal ? $('overlay') : $('home').hidden ? $('viewer') : $('home');
    if (key === 'Tab' && modal) {
      const all = Array.from(root.querySelectorAll('button,input'));
      const next = (all.indexOf(source) + (event.shiftKey ? -1 : 1) + all.length) % all.length;
      event.preventDefault();
      all[next].focus();
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
    const vertical = key === 'ArrowUp' || key === 'ArrowDown';
    const direction = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
    if (!vertical && source.tagName === 'INPUT' && !source.readOnly && source.value) return;
    event.preventDefault();
    const from = source.getBoundingClientRect();
    let best;
    let score = Infinity;
    for (const other of root.querySelectorAll('button:enabled,input,iframe,video[controls]')) {
      if (source === other || !other.getClientRects().length) continue;
      const to = other.getBoundingClientRect();
      const dx = (to.left + to.right - from.left - from.right) / 2;
      const dy = (to.top + to.bottom - from.top - from.bottom) / 2;
      const axis = vertical ? dy : dx;
      const distance = vertical ? Math.abs(dx) : Math.abs(dy);
      if (axis * direction < 2 || (!vertical && distance > from.height * .66)) continue;
      const cost = Math.abs(axis) + distance * (vertical ? .56 : 2);
      if (cost < score) { best = other; score = cost; }
    }
    const content = $('content');
    if (!modal && !$('viewer').hidden && vertical && content.scrollHeight > content.clientHeight) {
      const top = content.getBoundingClientRect().top;
      const bounds = best && best.getBoundingClientRect();
      const below = direction > 0 && (!bounds || bounds.top > innerHeight - 24);
      const above = direction < 0 && (!bounds || bounds.bottom < top + 24);
      if ((below && content.scrollTop + content.clientHeight < content.scrollHeight - 1) ||
          (above && content.scrollTop > 0)) {
        content.scrollTop += direction * content.clientHeight * .63;
        return;
      }
    }
    if (best) best.focus();
  }

  $('close').onclick = closePanel;
  $('overlay').onclick = event => { if (event.target === $('overlay')) closePanel(); };
  $('bookmarks').onclick = () => showList(true);
  $('history').onclick = () => showList(false);
  $('protection').onclick = $('change').onclick = protection;
  $('back').onclick = () => move(-1);
  $('forward').onclick = () => move(1);
  $('reload').onclick = display;
  $('save').onclick = toggleBookmark;
  $('homeButton').onclick = goHome;
  function checkProtection() {
    const box = panel('Streaming protection');
    box.appendChild(element('p', 'This local test runs the filters on a sample playlist. It makes no network requests.'));
    const sample = [
      '#EXTM3U', '#EXT-X-TARGETDURATION:5',
      '#EXTINF:5,', 'opening.ts',
      '#EXT-X-CUE-OUT:5', '#EXTINF:5,', 'insert.ts', '#EXT-X-CUE-IN',
      '#EXTINF:5,', 'https://doubleclick.net/spot.ts',
      '#EXTINF:5,', 'ads/clip.ts',
      '#EXTINF:5,', 'ending.ts', '#EXT-X-ENDLIST'
    ];
    const tests = [['opening.ts', 'Opening'], ['insert.ts', 'Ad break'],
      ['doubleclick.net', 'Ad host'], ['ads/clip.ts', 'Ad path'], ['ending.ts', 'Ending']];
    try {
      const result = window.BeyondStream.inspect(sample.join('\n'), 'https://example.org/test.m3u8');
      const row = element('div', '', 'timeline');
      for (const [pattern, name] of tests) {
        const skipped = !result.text.includes(pattern);
        const part = element('div', '', skipped ? 'skipped' : 'kept');
        part.append(icon(skipped ? 'ShieldBan' : 'Check'), element('span', name),
          element('small', skipped ? 'Skipped' : 'Kept'));
        row.appendChild(part);
      }
      box.append(row, element('h2', result.removed + ' of 5 test segments removed'));
    } catch (_) {
      box.appendChild(element('h2', 'The filter test could not finish.'));
    }
    box.append(element('p', 'Open videos from Reader for protected playback. Site view and ads recorded into a video can still show advertising.'));
    const ok = button('Done', closePanel, 'primary');
    box.appendChild(ok);
    ok.focus();
  }
  $('shieldTest').onclick = checkProtection;
  $('tour').onclick = () => push({ url: '', name: 'Quick tour', mode: 'Reader' });
  bindAddress($('query'), $('go'));
  bindAddress($('address'), $('visit'));
  document.addEventListener('keydown', directional);
  tick();
  setInterval(tick, 15000);
  loadBookmarks();
  renderShortcuts();
  goHome();
})();
