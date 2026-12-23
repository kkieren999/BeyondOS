// Build a webOS v2 IPK locally. The TV app has no Node dependencies.
const fs = require('node:fs');
const path = require('node:path');
const tar = require('tar');

function stage(source, target) {
  fs.cpSync(source, target, {
    recursive: true,
    filter(file) {
      const stat = fs.lstatSync(file);
      if (stat.isSymbolicLink()) throw new Error('Refusing to package symlink ' + file);
      const name = path.basename(file);
      if (file === source) return true;
      if (name.startsWith('.') || /^(node_modules|tests?|coverage|scripts)$/i.test(name)) return false;
      if (stat.isDirectory()) return true;
      if (!stat.isFile() || /\.(test|spec)\.js$/i.test(name)) return false;
      return name === 'appinfo.json' || /\.(html|js|css|png|jpe?g|webp|svg|woff2?|ttf|txt)$/i.test(name);
    }
  });
}

// IPK uses a Unix ar container with three short, fixed entry names.
function member(name, data) {
  const header = [name, '0', '0', '0', '100644', String(data.length)]
    .map((value, i) => value.padEnd([16, 12, 6, 6, 8, 10][i])).join('') + '\x60\n';
  return Buffer.concat([Buffer.from(header), data, Buffer.from(data.length % 2 ? '\n' : '')]);
}

function archive(cwd, name) {
  return Buffer.concat(Array.from(tar.createSync({
    cwd, gzip: true, portable: true, mtime: new Date('2000-01-01T00:00:00Z'),
    onWriteEntry(entry) { entry.mode = entry.type === 'Directory' ? 0o755 : 0o644; }
  }, [name])));
}

function build(root) {
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const work = fs.mkdtempSync(path.join(dist, 'build-'));
  try {
    const source = path.join(root, 'app');
    const { id, version, main, icon, largeIcon } = JSON.parse(fs.readFileSync(path.join(source, 'appinfo.json'), 'utf8'));
    if (!/^[a-z][a-z0-9.-]+$/.test(id || '') || !/^\d+\.\d+\.\d+$/.test(version || '')) {
      throw new Error('Invalid app ID or version in appinfo.json');
    }
    const app = path.join(work, 'usr', 'palm', 'applications', id);
    const meta = path.join(work, 'usr', 'palm', 'packages', id);
    stage(source, app);
    for (const name of [main, icon, largeIcon]) {
      if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name || '') ||
          !fs.statSync(path.join(app, name), { throwIfNoEntry: false })?.isFile()) {
        throw new Error('Missing or invalid app resource: ' + name);
      }
    }
    fs.mkdirSync(meta, { recursive: true });
    fs.writeFileSync(path.join(meta, 'packageinfo.json'), JSON.stringify({ id, version, app: id }, null, 2) + '\n');
    const bytes = fs.readdirSync(path.join(work, 'usr'), { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile()).reduce((sum, entry) =>
        sum + fs.statSync(path.join(entry.parentPath, entry.name)).size, 0);
    fs.writeFileSync(path.join(work, 'control'), [
      'Package: ' + id, 'Version: ' + version, 'Section: misc', 'Priority: optional',
      'Architecture: all', 'Installed-Size: ' + bytes, 'Maintainer: BeyondOS',
      'Description: BeyondOS launcher for LG webOS TV',
      'webOS-Package-Format-Version: 2', 'webOS-Packager-Version: ' + version, ''
    ].join('\n'));
    const filename = id + '_' + version + '_all.ipk';
    fs.writeFileSync(path.join(work, filename), Buffer.concat([
      Buffer.from('!<arch>\n'), member('debian-binary', Buffer.from('2.0\n')),
      member('control.tar.gz', archive(work, 'control')), member('data.tar.gz', archive(work, 'usr'))
    ]));
    const destination = path.join(dist, filename);
    fs.renameSync(path.join(work, filename), destination);
    return destination;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

if (require.main === module) console.log('Created', build(path.resolve(__dirname, '..')));
module.exports = { build, stage };
