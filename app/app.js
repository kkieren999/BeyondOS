(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const { apps, sources, walls, timers, limit, validID, normalise, move, neighbour } = window.Beyond;
  const tv = window.TV;
  const key = 'beyondos.v1';
  const overlay = $('overlay');
  const content = $('content');
  const favourites = $('favourites');
  const inputs = $('inputs');
  let prefs, toastTimer, sleepTimer, closing, launching = false;
  let returnFocus = $('edit');
  let lastFavourite = 0;
  const catalogue = () => apps.concat(prefs.custom);
  const byID = id => catalogue().find(item => item.id === id);
  const namedInputs = () => sources.map((s, i) => Object.assign({}, s, { name: prefs.labels[i] }));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function icon(name) {
    const node = el('span', 'i i-' + name);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function button(name, action, className, glyph, detail) {
    const b = el('button', className || 'option');
    if (glyph) b.append(icon(glyph));
    b.append(el('span', 'label', name));
    if (detail) b.append(el('small', '', detail));
    b.onclick = action;
    return b;
  }

  function hint(text) { return el('p', 'hint', text); }
  function list(parent, items) {
    const box = el('div', 'options');
    items.forEach(item => box.append(item));
    parent.append(box);
  }
  function notify(message) {
    clearTimeout(toastTimer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3600);
  }
  function save() {
    try { localStorage.setItem(key, JSON.stringify(prefs)); }
    catch (_) { notify('Storage unavailable. Changes will last for this session only.'); }
  }
  try { prefs = normalise(JSON.parse(localStorage.getItem(key))); }
  catch (_) { prefs = normalise(); }

  function clock() {
    const now = new Date();
    const hours = now.getHours();
    const pad = number => String(number).padStart(2, '0');
    $('time').textContent = (prefs.clock24 ? pad(hours) : hours % 12 || 12) + ':' + pad(now.getMinutes());
    $('period').textContent = prefs.clock24 ? '' : (hours < 12 ? 'AM' : 'PM');
    $('date').textContent = now.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function launch(item) {
    if (launching) return;
    if (!tv.isTV) {
      notify(item.name + ' · Preview only. Launch this shortcut on your LG TV.');
      return;
    }
    launching = true;
    tv.launch(item.id).catch(error => notify(item.name + ' · ' + error.message))
      .finally(() => { launching = false; });
  }

  function tile(item, action) {
    const b = el('button', 'tile ' + (item.art || 'custom'));
    b.setAttribute('aria-label', item.name);
    b.dataset.app = item.id;
    if (item.logo) {
      const image = el('img');
      image.alt = '';
      image.onerror = function () {
        if (image.parentNode) image.parentNode.replaceChild(el('span', 'plain', item.name), image);
      };
      image.src = 'assets/brands/' + item.art + '.png';
      b.append(image);
    } else {
      b.append(el('span', 'plain', item.name));
    }
    b.onclick = action;
    return b;
  }

  function home() {
    favourites.textContent = '';
    prefs.favourites.forEach(id => {
      const item = byID(id);
      favourites.append(tile(item, () => launch(item)));
    });
    if (prefs.favourites.length < limit) {
      favourites.append(button('Add', () => pickApp(prefs.favourites.length), 'tile', 'Plus'));
    }
    inputs.textContent = '';
    namedInputs().forEach(item => inputs.append(button(item.name, () => launch(item), 'source', item.icon)));
    document.body.dataset.wall = prefs.wall;
    clock();
  }

  // Each subview supplies its own Back action so cancelling a form never
  // commits changes and focus returns to a predictable place.
  function panel(title, wide, onBack) {
    if (overlay.hidden) returnFocus = document.activeElement;
    $('toast').hidden = true;
    $('home').setAttribute('aria-hidden', 'true');
    overlay.hidden = false;
    $('dialog').className = wide ? 'wide' : '';
    $('title').textContent = title;
    content.textContent = '';
    closing = onBack || close;
    $('close').setAttribute('aria-label', onBack ? 'Back' : 'Close');
    $('close').firstElementChild.className = onBack ? 'i i-ArrowLeft' : 'i i-X';
  }
  function close() {
    $('toast').hidden = true;
    overlay.hidden = true;
    $('home').removeAttribute('aria-hidden');
    content.textContent = '';
    const target = returnFocus && returnFocus.isConnected && returnFocus !== document.body ?
      returnFocus : favourites.firstChild;
    target.focus();
  }

  function field(label, value, max, placeholder) {
    const wrapper = el('label', '', label);
    const input = el('input');
    input.type = 'text';
    input.value = value;
    input.maxLength = max;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = placeholder || '';
    wrapper.append(input);
    content.append(wrapper);
    return input;
  }

  function grid(items, select, slot) {
    const box = el('div', 'library');
    if (!items.length) box.append(hint('No matching shortcuts.'));
    items.forEach(item => {
      const entry = el('div', 'entry');
      const b = item.icon ? button(item.name, () => select(item), 'tile', item.icon)
        : tile(item, () => select(item));
      const caption = el('div', 'caption');
      if (prefs.favourites.includes(item.id)) caption.append(icon('Star'));
      const name = el('span', 'label', item.name);
      caption.append(name);
      entry.append(b, caption);
      box.append(entry);
      if (tv.isTV && !item.icon) {
        tv.installed(item.id).then(exists => {
          if (!exists) {
            caption.classList.add('missing');
            name.textContent = item.name + ' · Not installed';
          }
        }).catch(() => { /* Unknown status does not block launch. */ });
      }
    });
    (slot || content).append(box);
    return box;
  }

  function library() {
    panel('All apps', true);
    const bar = el('div', 'toolrow');
    bar.append(hint('Stars mark your favourites.'), button('Add shortcut', addApp, 'action', 'Plus'));
    content.append(bar);
    const box = grid(catalogue(), launch);
    box.querySelector('button').focus();
  }

  function addApp() {
    panel('Add shortcut', false, library);
    content.append(hint('Use the webOS ID of an app already installed on your TV.'));
    const name = field('App name', '', 26, 'My app');
    const id = field('App ID', '', 128, 'com.example.app');
    const add = button('Add to all apps', () => {
      const code = id.value.trim();
      if (!name.value.trim()) { name.focus(); return notify('Enter an app name.'); }
      if (!validID(code)) { id.focus(); return notify('Enter a valid webOS app ID.'); }
      if (byID(code) || sources.some(source => source.id === code)) {
        id.focus();
        return notify('That shortcut already exists.');
      }
      prefs.custom.push({ id: code, name: name.value.trim(), custom: true });
      save();
      library();
      content.querySelector('.entry:last-child button').focus();
    }, 'option primary', 'Plus');
    list(content, [add]);
    name.focus();
  }

  function search() {
    panel('Search', true);
    const query = el('input');
    query.id = 'query';
    query.placeholder = 'Search apps and inputs';
    query.setAttribute('aria-label', query.placeholder);
    query.maxLength = 64;
    const results = el('div');
    content.append(query, results);
    query.oninput = () => {
      results.textContent = '';
      const needle = query.value.toLowerCase().trim();
      const matches = catalogue().concat(namedInputs()).filter(item => item.name.toLowerCase().includes(needle));
      grid(matches, launch, results);
    };
    query.oninput();
    query.focus();
  }

  function edit(index) {
    panel('Edit favourites', true);
    content.append(hint('Select a tile to move, replace or remove it.'));
    const box = el('div', 'tiles');
    prefs.favourites.forEach((id, i) => box.append(tile(byID(id), () => editTile(i))));
    if (prefs.favourites.length < limit) {
      box.append(button('Add', () => pickApp(prefs.favourites.length), 'tile', 'Plus'));
    }
    content.append(box);
    const done = button('Done', close, 'action', 'Check');
    const bar = el('div', 'done');
    bar.append(done);
    content.append(bar);
    box.children[Math.min(index || 0, box.children.length - 1)].focus();
  }

  function editTile(index, focus) {
    const ids = prefs.favourites;
    panel(byID(ids[index]).name, false, () => edit(index));
    const shift = delta => {
      move(ids, index, index + delta);
      save();
      home();
      editTile(index + delta, delta);
    };
    const left = button('Move left', () => shift(-1), 'option', 'ArrowLeft');
    const right = button('Move right', () => shift(1), 'option', 'ArrowRight');
    left.disabled = index === 0;
    right.disabled = index === ids.length - 1;
    const replace = button('Replace', () => pickApp(index), 'option', 'LayoutGrid');
    const remove = button('Remove from favourites', () => {
      ids.splice(index, 1);
      save();
      home();
      edit(index);
    }, 'option', 'Trash2');
    content.append(hint('Position ' + (index + 1) + ' of ' + ids.length));
    list(content, [left, right, replace, remove, button('Done', () => edit(index), 'option', 'Check')]);
    const next = focus === 1 ? right : left;
    (next.disabled ? content.querySelector('button:enabled') : next).focus();
  }

  function pickApp(index) {
    panel('Choose a favourite', true, () => edit(index));
    const available = catalogue().filter(item => !prefs.favourites.includes(item.id));
    const box = grid(available, item => {
      prefs.favourites[index] = item.id;
      save();
      home();
      edit(index);
    });
    box.querySelector('button').focus();
  }

  function renameInputs(index) {
    panel('Input names', false, () => settings(3));
    const options = sources.map((source, i) => button(source.name, () => {
      panel('Rename ' + source.name, false, () => renameInputs(i));
      const name = field('Name on the home screen', prefs.labels[i], 16, source.name);
      function rename(text) {
        prefs.labels[i] = text || source.name;
        save();
        home();
        renameInputs(i);
      }
      list(content, [button('Save', () => rename(name.value.trim()), 'option primary', 'Check'),
        button('Use original name', () => rename(''), 'option', 'RotateCcw')]);
      name.focus();
      name.select();
    }, 'option', source.icon, prefs.labels[i]));
    list(content, options);
    options[index || 0].focus();
  }

  function manageShortcuts() {
    panel('Remove shortcuts', false, () => settings(4));
    content.append(hint('This only removes the shortcut from BeyondOS. Your apps stay installed.'));
    const options = prefs.custom.map(item => button(item.name, () => {
      prefs.custom = prefs.custom.filter(app => app.id !== item.id);
      prefs.favourites = prefs.favourites.filter(id => id !== item.id);
      save();
      home();
      if (prefs.custom.length) manageShortcuts();
      else settings();
    }, 'option', 'Trash2', 'Remove'));
    list(content, options);
    options[0].focus();
  }

  function settings(index) {
    panel('Settings');
    function cycle(name, options, row) {
      prefs[name] = options[(options.indexOf(prefs[name]) + 1) % options.length];
      save();
      document.body.dataset.wall = prefs.wall;
      clock();
      wake();
      settings(row);
    }
    const buttons = [
      button('Wallpaper', () => cycle('wall', walls, 0), 'option', 'Image', prefs.wall),
      button('Clock', () => cycle('clock24', [true, false], 1), 'option', 'Clock3', prefs.clock24 ? '24 hour' : '12 hour'),
      button('Blank screen after', () => cycle('timer', timers, 2), 'option', 'Moon', prefs.timer ? prefs.timer + ' min' : 'Off'),
      button('Input names', () => renameInputs(), 'option', 'HdmiPort', 'Edit')
    ];
    if (prefs.custom.length) buttons.push(button('Remove shortcuts', manageShortcuts, 'option', 'Trash2', String(prefs.custom.length)));
    buttons.push(button('About BeyondOS', about, 'option', 'Info', '0.2.1'));
    list(content, buttons);
    buttons[index || 0].focus();
  }

  function about() {
    panel('BeyondOS 0.2.1', false, () => settings());
    content.append(hint(tv.isTV ? 'webOS bridge detected. App and input availability depends on this TV.'
      : 'Browser preview. App and HDMI shortcuts need an LG TV.'),
    hint('Use the arrow keys and OK to choose an item. Back or Escape returns to the previous screen.'),
    hint('Your preferences stay on this device. BeyondOS leaves LG Home, installed apps and TV settings in place.'));
    $('close').focus();
  }

  function back() {
    if (!overlay.hidden) { closing(); return; }
    if (!tv.isTV) { favourites.firstChild.focus(); return; }
    panel('Close BeyondOS?');
    const cancel = button('Stay here', close, 'option', 'House');
    list(content, [cancel, button('Exit launcher', () => tv.exit(), 'option', 'Power')]);
    cancel.focus();
  }

  $('settings').onclick = () => settings();
  $('apps').onclick = library;
  $('search').onclick = search;
  $('edit').onclick = () => edit();
  $('close').onclick = () => closing();
  overlay.onclick = event => { if (event.target === overlay) closing(); };

  function rect(node) {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
  }

  function controls() {
    const container = overlay.hidden ? $('home') : $('dialog');
    return Array.from(container.querySelectorAll('button:enabled,input'));
  }

  function navigate(event) {
    const keyName = event.key;
    const keyCode = event.keyCode || event.which;
    const current = document.activeElement;
    const typing = current.tagName === 'INPUT';
    if (keyName === 'Escape' || keyCode === 461 || keyName === 'GoBack' || keyName === 'BrowserBack' || (!typing && keyName === 'Backspace')) {
      event.preventDefault();
      if (!event.repeat) back();
      return;
    }
    if (keyName === 'Tab') {
      const buttons = controls();
      const offset = event.shiftKey ? -1 : 1;
      const index = (buttons.indexOf(current) + offset + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[index].focus();
      return;
    }
    if (keyName === 'Enter' || keyCode === 13 || keyName === 'OK') {
      event.preventDefault();
      if (!event.repeat) {
        if (typing) {
          const fields = controls();
          const target = fields[fields.indexOf(current) + 1];
          if (target) target.focus();
        } else if (current.tagName === 'BUTTON') current.click();
        else controls()[0].focus();
      }
      return;
    }
    const direction = { ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down',
      Left: 'left', Up: 'up', Right: 'right', Down: 'down' }[keyName] ||
      { 37: 'left', 38: 'up', 39: 'right', 40: 'down' }[keyCode];
    if (!direction || (typing && (direction === 'left' || direction === 'right'))) return;
    event.preventDefault();
    const buttons = controls();
    if (!buttons.includes(current)) { buttons[0].focus(); return; }
    // The home toolbar sits above a large clock. Keep its navigation
    // independent of screen shape and the number of pinned shortcuts.
    if (overlay.hidden) {
      if (current.parentNode === favourites && direction === 'up' &&
          current.offsetTop === favourites.firstChild.offsetTop) {
        lastFavourite = Array.from(favourites.children).indexOf(current);
        $('edit').focus();
        return;
      }
      if (current === $('edit') && direction === 'down') {
        (favourites.children[lastFavourite] || favourites.firstChild).focus();
        return;
      }
      if (current === $('edit') && direction === 'up') { $('apps').focus(); return; }
      if (current.closest('nav') && direction === 'down') { $('edit').focus(); return; }
    }
    const next = neighbour(rect(current), buttons.map(rect), direction);
    if (next !== -1) {
      buttons[next].focus();
      if (content.contains(buttons[next])) {
        const entry = buttons[next].closest('.entry') || buttons[next];
        entry.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  // The first press after the idle timeout only wakes the screen.
  function wake(event) {
    clearTimeout(sleepTimer);
    if (!$('idle').hidden) {
      $('idle').hidden = true;
      if (event) { event.preventDefault(); event.stopImmediatePropagation(); }
    }
    if (prefs.timer && !document.hidden) {
      sleepTimer = setTimeout(() => { $('idle').hidden = false; }, prefs.timer * 60000);
    }
  }
  document.addEventListener('keydown', wake, true);
  document.addEventListener('keydown', navigate);
  document.addEventListener('mousemove', wake, true);
  document.addEventListener('click', wake, true);
  document.addEventListener('wheel', wake, true);
  document.addEventListener('visibilitychange', () => { wake(); clock(); });
  document.addEventListener('mousemove', event => {
    const button = event.target.closest && event.target.closest('button:enabled');
    if (button && document.activeElement !== button && document.activeElement.tagName !== 'INPUT') button.focus({ preventScroll: true });
  });
  home();
  $('home').hidden = false;
  $('startup').hidden = true;
  favourites.firstChild.focus();
  wake();
  setInterval(clock, 10000);
})();

