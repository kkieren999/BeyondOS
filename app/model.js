// Only known IDs can be queried on stock webOS. User shortcuts extend this list.
(function (root) {
  'use strict';
  const apps = [
    ['netflix', 'Netflix', 'netflix'],
    ['youtube.leanback.v4', 'YouTube', 'youtube'],
    ['amazon', 'Prime Video', 'prime'],
    ['com.disney.disneyplus-prod', 'Disney+', 'disney'],
    ['com.apple.appletv', 'Apple TV', 'apple'],
    ['spotify-beehive', 'Spotify', 'spotify'],
    ['cdp-30', 'Plex', 'plex'],
    ['org.jellyfin.webos', 'Jellyfin', 'jellyfin'],
    ['com.webos.app.browser', 'Web Browser', 'browser'],
    ['io.github.kkieren999.beyondbrowser', 'Beyond Browser', 'beyondbrowser']
  ].map(([id, name, art], index) => ({ id, name, art, logo: index < 7 || art === 'beyondbrowser' }));
  const sources = ['Live TV', 'HDMI 1', 'HDMI 2', 'HDMI 3', 'HDMI 4'].map((name, i) => ({
    name, id: 'com.webos.app.' + (i ? 'hdmi' + i : 'livetv'),
    icon: i ? 'HdmiPort' : 'Tv'
  }));
  const walls = ['Alpine', 'Dusk', 'Black'];
  const timers = [2, 5, 10, 0];
  const limit = 6;

  function validID(id) {
    return typeof id === 'string' && /^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(id) &&
      id !== 'io.github.kkieren999.beyondos';
  }

  function normalise(data) {
    const raw = data && typeof data === 'object' ? data : {};
    const known = new Set(apps.concat(sources).map(item => item.id));
    const custom = [];
    if (Array.isArray(raw.custom)) {
      raw.custom.forEach(item => {
        if (!item || !validID(item.id) || known.has(item.id) ||
            typeof item.name !== 'string' || !item.name.trim()) return;
        custom.push({ name: item.name.trim().slice(0, 26), id: item.id, custom: true });
        known.add(item.id);
      });
    }
    const ids = apps.concat(custom).map(item => item.id);
    const favourites = Array.isArray(raw.favourites)
      ? Array.from(new Set(raw.favourites.filter(id => ids.includes(id)))).slice(0, limit)
      : ids.slice(0, limit);
    return {
      favourites, custom,
      labels: sources.map((source, i) => {
        const label = Array.isArray(raw.labels) && raw.labels[i];
        return typeof label === 'string' && label.trim() ? label.trim().slice(0, 16) : source.name;
      }),
      wall: walls.includes(raw.wall) ? raw.wall : walls[0],
      timer: timers.includes(raw.timer) ? raw.timer : timers[0],
      clock24: raw.clock24 === true
    };
  }

  function move(items, from, to) {
    if (to < 0 || to >= items.length || from < 0 || from >= items.length) return;
    items.splice(to, 0, items.splice(from, 1)[0]);
  }

  // Focus follows the nearest control in the next row or column. Prefer
  // overlapping controls so offsets between the two home rows feel natural.
  function neighbour(rect, options, direction) {
    const vertical = direction === 'up' || direction === 'down';
    const sign = direction === 'up' || direction === 'left' ? -1 : 1;
    const main = vertical ? 'y' : 'x';
    const cross = vertical ? 'x' : 'y';
    const size = vertical ? 'height' : 'width';
    const width = vertical ? 'width' : 'height';
    let best = Infinity;
    let index = -1;
    options.forEach((other, i) => {
      const forward = sign * (other[main] - rect[main]);
      if (forward < (rect[size] + other[size]) * .45) return;
      const side = Math.abs(other[cross] - rect[cross]);
      const gap = Math.max(0, side - (rect[width] + other[width]) / 2);
      if (!vertical && gap > 0) return;
      const score = forward + side * .4 + gap * 2;
      if (score < best) { best = score; index = i; }
    });
    return index;
  }

  root.Beyond = { apps, sources, walls, timers, limit, validID, normalise, move, neighbour };
})(typeof window !== 'undefined' ? window : module.exports);
