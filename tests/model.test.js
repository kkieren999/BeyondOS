const test = require('node:test');
const assert = require('node:assert/strict');
const { Beyond } = require('../app/model.js');
const { validID, normalise, neighbour, move } = Beyond;

test('personal settings are local, normalised and do not duplicate app IDs', () => {
  const raw = {
    favourites: ['netflix', 'netflix', 'com.my.app', 'nothing'],
    custom: [{ id: 'netflix', name: 'Duplicate' }, { id: 'com.my.app', name: ' Custom ' },
      { id: 'com.webos.app.hdmi1', name: 'Reserved' }, null, { id: 'invalid app' }],
    labels: ['', 'Console'], timer: -10, wall: 'bogus'
  };
  const prefs = normalise(raw);
  assert.deepEqual(prefs.favourites, ['netflix', 'com.my.app']);
  assert.deepEqual(prefs.custom, [{ id: 'com.my.app', name: 'Custom', custom: true }]);
  assert.deepEqual(prefs.labels, ['Live TV', 'Console', 'HDMI 2', 'HDMI 3', 'HDMI 4']);
  assert.equal(prefs.timer, 2);
  assert.equal(prefs.wall, 'Alpine');
  assert.deepEqual(normalise(prefs), prefs);
});

test('intentionally empty favourites and disabled timer survive reload', () => {
  assert.equal(normalise(null).favourites.length, 6);
  const prefs = normalise({ favourites: [], timer: 0 });
  assert.deepEqual(prefs.favourites, []);
  assert.equal(prefs.timer, 0);
});

test('only app identifiers can be launched', () => {
  for (const id of ['javascript:alert(1)', 'a/b', '', 'io.github.kkieren999.beyondos', 'a'.repeat(129)]) {
    assert.equal(validID(id), false);
  }
  for (const item of Beyond.apps.concat(Beyond.sources)) assert.equal(validID(item.id), true);
});

test('reorder respects the bounds of the row', () => {
  const ids = ['a', 'b', 'c'];
  move(ids, 0, -1);
  move(ids, 2, 3);
  assert.deepEqual(ids, ['a', 'b', 'c']);
  move(ids, 0, 2);
  assert.deepEqual(ids, ['b', 'c', 'a']);
});

test('arrows stay in the row and vertical movement follows adjacent rows', () => {
  const cell = (x, y) => ({ x, y, width: 80, height: 40 });
  const items = [cell(100, 50), cell(200, 50), cell(90, 110), cell(210, 110)];
  assert.equal(neighbour(items[0], items, 'right'), 1);
  assert.equal(neighbour(items[1], items, 'right'), -1);
  assert.equal(neighbour(items[0], items, 'down'), 2);
  assert.equal(neighbour(items[3], items, 'up'), 1);
});
