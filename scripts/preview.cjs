// Serve only packaged application files on the loopback interface.
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..', 'app');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg' };
function preview() {
  return http.createServer((req, res) => {
    const name = req.url.split('?')[0];
    const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
    const type = types[path.extname(file)];
    if (!type || !file.startsWith(root + path.sep) || !fs.existsSync(file) ||
        !fs.realpathSync(file).startsWith(root + path.sep)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}
if (require.main === module) {
  const server = preview();
  server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
    console.log('BeyondOS preview http://127.0.0.1:' + server.address().port);
  });
}
module.exports = preview;
