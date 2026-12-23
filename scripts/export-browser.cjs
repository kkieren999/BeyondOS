// Single-file UI demo. The local Reader service stays on the TV or preview server.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '../browser');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
function data(file) {
  const type = { '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png' }[path.extname(file)];
  if (!type) throw new Error('Unknown asset ' + file);
  return 'data:' + type + ';base64,' + fs.readFileSync(path.join(root, file)).toString('base64');
}
const css = ['icons.css', 'style.css'].map(read).join('\n')
  .replace(/url\((assets\/[\w.-]+)\)/g, (_, file) => 'url(' + data(file) + ')');
const scripts = Array.from(read('index.html').matchAll(/<script defer src="([\w.-]+)"><\/script>/g),
  ([, file]) => file === 'hls.light.min.js'
    ? fs.readFileSync(require.resolve('hls.js/dist/hls.light.min.js'), 'utf8').replace(/\r\n/g, '\n')
    : read(file)).join('\n');
if (/<\/script/i.test(scripts)) throw new Error('Unsafe closing tag in inline script');
const hash = source => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'";
const csp = "default-src 'none'; img-src data:; font-src data:; frame-src https:; media-src https: blob:; connect-src https:; script-src " +
  hash(scripts) + "; style-src " + hash(css) + "; base-uri 'none'; form-action 'none'";
const notices = ['assets/inter-LICENSE.txt', 'assets/lucide-LICENSE.txt', 'filters-LICENSE.txt', 'hls-LICENSE.txt']
  .map(read).join('\n').replace(/--/g, '—');
const html = read('index.html')
  .replace(/content="default-src [^"]*"/, 'content="' + csp + '"')
  .replace(/ *<script defer .*<\/script>\n/g, '')
  .replace(/ *<link rel="stylesheet".*\n/g, '')
  .replace('href="icon.png"', 'href="' + data('icon.png') + '"')
  .replace('src="assets/mark.png"', 'src="' + data('assets/mark.png') + '"')
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace('</body>', () => '<script>' + scripts + '</script>\n<!--\n' + notices + '\n-->\n</body>');
const dist = path.resolve(root, '../dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'Beyond-Browser-preview.html'), html);
