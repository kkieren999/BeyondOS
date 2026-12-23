// Export the same UI as one offline HTML file, without a TV service bridge.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const app = path.join(__dirname, '..', 'app');
const read = file => fs.readFileSync(path.join(app, file), 'utf8').replace(/\r\n/g, '\n');
function data(file) {
  const mime = { '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' }[path.extname(file)];
  if (!mime) throw Error('Unexpected asset ' + file);
  return 'data:' + mime + ';base64,' + fs.readFileSync(path.join(app, file)).toString('base64');
}
const logos = {};
for (const file of fs.readdirSync(path.join(app, 'assets/brands'))) {
  if (file.endsWith('.png')) logos[file.slice(0, -4)] = data('assets/brands/' + file);
}
const css = (read('icons.css') + read('style.css')).replace(/url\(["']?(assets\/[\w.-]+)["']?\)/g,
  (_, file) => 'url(' + data(file) + ')');
const js = [
  'window.TV = { isTV: false };',
  'const previews = ' + JSON.stringify(logos) + ';',
  read('model.js'),
  read('app.js').replace("'assets/brands/' + item.art + '.png'", 'previews[item.art]')
].join('\n');
const hash = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";
const csp = "default-src 'none'; img-src data:; font-src data:; script-src " + hash(js) +
  "; style-src " + hash(css) + "; base-uri 'none'; form-action 'none'";
const notices = ['inter', 'lucide'].map(name => read('assets/' + name + '-LICENSE.txt'))
  .concat(read('../docs/brands.md')).join('\n').replace(/--/g, '—');
const html = read('index.html')
  .replace(/content="default-src [^"]*"/, 'content="' + csp + '"')
  .replace(/ *<script defer .*<\/script>\n/g, '')
  .replace(/ *<link rel="stylesheet".*\n/g, '')
  .replace('href="icon.png"', 'href="' + data('icon.png') + '"')
  .replace('src="assets/mark.png"', 'src="' + data('assets/mark.png') + '"')
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace('</body>', () => '<script>' + js + '</script>\n<!--\n' + notices + '\n-->\n</body>');
const dist = path.resolve(app, '..', 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'BeyondOS-preview.html'), html);
