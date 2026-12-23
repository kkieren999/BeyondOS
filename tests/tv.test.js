'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../app/tv.js'), 'utf8');
const manager = 'luna://com.webos.applicationManager';

function load(window, schedule = setTimeout) {
  vm.runInNewContext(source, { window, setTimeout: schedule, clearTimeout });
  return window.TV;
}

test('desktop preview never opens or closes a real app', async () => {
  const tv = load({ close: assert.fail });
  assert.equal(tv.isTV, false);
  await assert.rejects(tv.launch('netflix'), /Preview/);
  await assert.rejects(tv.installed('netflix'), /Preview/);
  tv.exit();
});

test('native calls have independent callbacks, method-specific IDs and exit support', async () => {
  const pending = [];
  let closed = false;
  class PalmServiceBridge {
    call(uri, data) {
      pending.push({ uri, data: JSON.parse(data), reply: this.onservicecallback });
    }
  }
  const tv = load({ PalmServiceBridge, close: () => { closed = true; } });
  assert.equal(tv.isTV, true);
  const a = tv.installed('netflix');
  const b = tv.installed('amazon');
  assert.equal(pending[0].uri, manager + '/getAppLoadStatus');
  assert.deepEqual(pending[0].data, { appId: 'netflix' });
  pending[1].reply('{"returnValue":true,"exist":false}');
  pending[0].reply('{"returnValue":true,"exist":true}');
  assert.equal(await a, true);
  assert.equal(await b, false);
  const launch = tv.launch('netflix');
  assert.equal(pending[2].uri, manager + '/launch');
  assert.deepEqual(pending[2].data, { id: 'netflix' });
  pending[2].reply('{"returnValue":true}');
  assert.equal(await launch, undefined);
  tv.exit();
  assert.equal(closed, true);
});

test('SDK transport checks for explicit, successful results', async () => {
  let reply;
  const service = {
    request(uri, options) {
      assert.equal(uri, manager);
      assert.equal(options.method, 'getAppLoadStatus');
      assert.equal(options.parameters.appId, 'amazon');
      options.onComplete(reply);
    }
  };
  const tv = load({ webOS: { service } });
  reply = { returnValue: true, exist: true };
  assert.equal(await tv.installed('amazon'), true);
  reply = { returnValue: false, exist: false, errorText: 'Denied' };
  await assert.rejects(tv.installed('amazon'), /Denied/);
  reply = { returnValue: true };
  await assert.rejects(tv.installed('amazon'), /confirm installation/);
});

test('native error, bad JSON and thrown exceptions all reject', async () => {
  let reply;
  class PalmServiceBridge {
    call() {
      if (reply instanceof Error) throw reply;
      this.onservicecallback(reply);
    }
  }
  const tv = load({ PalmServiceBridge });
  reply = '{"returnValue":false,"errorCode":-101}';
  await assert.rejects(tv.launch('unknown'), /not found/);
  reply = '{';
  await assert.rejects(tv.launch('unknown'), /unreadable/);
  reply = new Error('Unavailable');
  await assert.rejects(tv.launch('unknown'), /Unavailable/);
});

test('a stalled request times out and cancels the native call', async () => {
  let trigger, cancelled = false;
  class PalmServiceBridge {
    call() {}
    cancel() { cancelled = true; }
  }
  const tv = load({ PalmServiceBridge }, callback => { trigger = callback; });
  const launch = tv.launch('netflix');
  trigger();
  await assert.rejects(launch, /did not respond/);
  assert.equal(cancelled, true);
});
