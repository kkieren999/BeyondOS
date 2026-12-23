const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Parser } = require('htmlparser2');
const { build, stage } = require('../scripts/build.cjs');

function fixture(t) {
  const dist = path.resolve(__dirname, '..', 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const root = fs.mkdtempSync(path.join(dist, 'beyondos-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'app', 'assets'), { recursive: true });
  return root;
}

test('stages runtime files without credentials, development tools or tests', t => {
  const root = fixture(t);
  const app = path.join(root, 'app');
  const out = path.join(root, 'out');
  fs.mkdirSync(path.join(app, 'node_modules'));
  for (const name of ['index.html', 'appinfo.json', 'assets/photo.jpg', 'assets/LICENSE.txt', 'app.js', 'style.css',
    'package.json', 'example.test.js', '.env', 'deploy.key', 'node_modules/dev.js']) {
    fs.writeFileSync(path.join(app, name), 'example');
  }
  stage(app, out);
  assert.deepEqual(fs.readdirSync(out).sort(), ['app.js', 'appinfo.json', 'assets', 'index.html', 'style.css']);
  assert.deepEqual(fs.readdirSync(path.join(out, 'assets')).sort(), ['LICENSE.txt', 'photo.jpg']);
});

test('rejects symbolic links', t => {
  const root = fixture(t);
  const app = path.join(root, 'app');
  fs.symlinkSync(root, path.join(app, 'escape'), 'junction');
  assert.throws(() => stage(app, path.join(root, 'out')), /symlink/);
});

function inspectPackage(root, target) {
  const source = path.resolve(__dirname, '..', target);
  fs.cpSync(source, path.join(root, target), { recursive: true });
  const { id, version, main } = JSON.parse(fs.readFileSync(path.join(source, 'appinfo.json'), 'utf8'));
  const output = build(root, target);
  assert.equal(path.basename(output), id + '_' + version + '_all.ipk');
  const ipk = fs.readFileSync(output);
  assert.equal(ipk.subarray(0, 8).toString(), '!<arch>\n');
  const parts = {};
  for (let offset = 8; offset < ipk.length;) {
    const name = ipk.toString('ascii', offset, offset + 16).trim();
    const size = Number(ipk.toString('ascii', offset + 48, offset + 58));
    assert.ok(size > 0 && offset + size + 60 <= ipk.length);
    parts[name] = ipk.subarray(offset + 60, offset + 60 + size);
    offset += 60 + size + size % 2;
  }
  assert.equal(parts['debian-binary'].toString(), '2.0\n');
  const { entriesSync } = require('tar');
  const control = entriesSync(parts['control.tar.gz']).next().value.text();
  assert.ok(control.includes('Package: ' + id + '\nVersion: ' + version + '\n'));
  const records = {};
  for (const entry of entriesSync(parts['data.tar.gz'])) {
    if (entry.type === 'File') records[entry.path] = Buffer.from(entry.bytes());
  }
  const info = JSON.parse(records['usr/palm/packages/' + id + '/packageinfo.json']);
  const prefix = 'usr/palm/applications/' + id + '/';
  new Parser({
    onopentag(tag, attrs) {
      if (!['link', 'script', 'img'].includes(tag)) return;
      const asset = tag === 'link' ? attrs.href : attrs.src;
      if (asset) assert.ok(records[prefix + asset]?.length, 'Missing ' + main + ' dependency: ' + asset);
    }
  }).end(records[prefix + main].toString());
  for (const filename of fs.readdirSync(source, { recursive: true })) {
    const local = path.join(source, filename);
    if (fs.statSync(local).isFile()) {
      const packaged = prefix + filename.split(path.sep).join('/');
      assert.ok(records[packaged]?.equals(fs.readFileSync(local)), 'Missing or changed file: ' + filename);
    }
  }
  assert.ok(fs.readFileSync(build(root, target)).equals(ipk), 'stable output for the same input');
  assert.deepEqual(fs.readdirSync(path.join(root, 'dist')), [path.basename(output)]);
  return { id, version, info, records };
}

test('launcher IPK contains the complete launcher without a browser service', t => {
  const { id, version, info, records } = inspectPackage(fixture(t), 'app');
  assert.deepEqual(info, { id, version, app: id });
  assert.equal(Object.keys(records).some(name => name.startsWith('usr/palm/services/')), false);
});

test('browser IPK includes only the registered reader runtime and notices', t => {
  const { id, version, info, records } = inspectPackage(fixture(t), 'browser');
  const service = id + '.reader';
  const prefix = 'usr/palm/services/' + service + '/';
  assert.deepEqual(info, { id, version, app: id, services: [service] });
  const names = Object.keys(records).filter(name => name.startsWith('usr/palm/services/'));
  assert.deepEqual(names.sort(), ['THIRD-PARTY.txt', 'package.json', 'service.js', 'services.json'].map(name => prefix + name));
  const pkg = JSON.parse(records[prefix + 'package.json']);
  assert.equal(pkg.name, service);
  assert.equal(pkg.main, 'service.js');
  assert.ok(records[prefix + pkg.main].length > 0);
  const manifest = JSON.parse(records[prefix + 'services.json']);
  assert.equal(manifest.id, service);
  assert.deepEqual(manifest.services.map(entry => entry.name), [service]);
});
