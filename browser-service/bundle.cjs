'use strict';

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

// Derive notices from the bundled modules so they stay in sync with the lockfile.
function licenses(inputs) {
  const notices = new Map();
  for (const input of Object.keys(inputs)) {
    const file = path.resolve(__dirname, input);
    if (!file.includes(path.sep + 'node_modules' + path.sep)) continue;
    let dir = path.dirname(file);
    while (!fs.existsSync(path.join(dir, 'LICENSE'))) {
      if (path.basename(dir) === 'node_modules' || path.dirname(dir) === dir) {
        throw new Error('Missing dependency license for ' + input);
      }
      dir = path.dirname(dir);
    }
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    notices.set(pkg.name + '@' + pkg.version, fs.readFileSync(path.join(dir, 'LICENSE'), 'utf8'));
  }
  return Array.from(notices, ([name, license]) => name + '\n' + license).sort().join('\n');
}

function stageService(targetDirectory) {
  const target = path.resolve(targetDirectory);
  fs.mkdirSync(target, { recursive: true });
  const result = esbuild.buildSync({
    absWorkingDir: __dirname,
    entryPoints: ['service.js'],
    outfile: path.join(target, 'service.js'),
    bundle: true,
    minify: true,
    platform: 'node',
    format: 'cjs',
    target: 'node8.12', // LG webOS TV 6.0
    // htmlparser2 uses Object.hasOwn for attributes. esbuild downlevels syntax
    // but leaves newer built-ins alone. Keep this fallback local to the bundle.
    define: { 'Object.hasOwn': 'readerHasOwn' },
    banner: { js: '"use strict"; function readerHasOwn(obj,key){return Object.prototype.hasOwnProperty.call(obj,key)}' },
    external: ['webos-service'],
    metafile: true
  });
  for (const file of ['package.json', 'services.json']) {
    fs.copyFileSync(path.join(__dirname, file), path.join(target, file));
  }
  const filterLicense = fs.readFileSync(path.join(__dirname, '../browser/filters-LICENSE.txt'), 'utf8');
  fs.writeFileSync(path.join(target, 'THIRD-PARTY.txt'), filterLicense + '\n' + licenses(result.metafile.inputs));
}

module.exports = { stageService };
