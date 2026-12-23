// Export the same one-file UI as the television build, with no service bridge.
const fs = require('node:fs');
const path = require('node:path');
const bundleLauncher = require('./bundle-launcher.cjs');
const root = path.join(__dirname, '..');
const app = path.join(root, 'app');
const notices = ['inter', 'lucide'].map(name => fs.readFileSync(path.join(app, 'assets', name + '-LICENSE.txt'), 'utf8'))
  .concat(fs.readFileSync(path.join(root, 'docs/brands.md'), 'utf8')).join('\n').replace(/--/g, '—');
const html = bundleLauncher(app, true).replace('</body>', () => '<!--\n' + notices + '\n-->\n</body>');
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'BeyondOS-preview.html'), html);
