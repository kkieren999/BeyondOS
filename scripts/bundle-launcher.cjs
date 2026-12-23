// Bundle the launcher's local resources into one HTML entry point.
// Keeps a restrictive CSP with exact hashes for the generated script and style.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function bundleLauncher(app, preview = false) {
  const read = file => fs.readFileSync(path.join(app, file), 'utf8').replace(/\r\n/g, '\n');
  const data = file => {
    const mime = { '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' }[path.extname(file)];
    if (!mime) throw Error('Unexpected embedded asset: ' + file);
    return 'data:' + mime + ';base64,' + fs.readFileSync(path.join(app, file)).toString('base64');
  };
  const logos = {};
  for (const file of fs.readdirSync(path.join(app, 'assets/brands'))) {
    if (file.endsWith('.png')) logos[file.slice(0, -4)] = data('assets/brands/' + file);
  }
  const css = (read('icons.css') + '\n' + read('style.css')).replace(
    /url\(["']?(assets\/[\w.-]+)["']?\)/g, (_, file) => 'url(' + data(file) + ')');
  const boot = read('boot.js');
  const js = [
    preview ? 'window.TV = { isTV: false };' : read('tv.js'),
    'var embeddedLogos = ' + JSON.stringify(logos) + ';',
    read('model.js'),
    read('app.js').replace("'assets/brands/' + item.art + '.png'", 'embeddedLogos[item.art]')
  ].join('\n');
  if (/<\/script/i.test(js + boot) || /<\/style/i.test(css)) throw Error('Unsafe HTML delimiter in launcher bundle');
  if (/url\(["']?assets\//.test(css) || js.includes("'assets/brands/'")) throw Error('Unbundled launcher asset');
  const hash = value => "'sha256-" + createHash('sha256').update(value).digest('base64') + "'";
  const csp = "default-src 'none'; img-src data:; font-src data:; script-src " + hash(boot) + ' ' + hash(js) +
    "; style-src " + hash(css) + "; base-uri 'none'; form-action 'none'; object-src 'none'";
  return read('index.html')
    .replace(/content="default-src [^"]*"/, 'content="' + csp + '"')
    .replace(/ *<script defer .*<\/script>\n/g, '')
    .replace(/ *<link rel="stylesheet".*\n/g, '')
    .replace('href="icon.png"', 'href="' + data('icon.png') + '"')
    .replace('src="assets/mark.png"', 'src="' + data('assets/mark.png') + '"')
    .replace('</head>', () => '<style>' + css + '</style></head>')
    .replace('</body>', () => '<script>' + boot + '</script>\n<script>' + js + '</script>\n</body>');
}
module.exports = bundleLauncher;
