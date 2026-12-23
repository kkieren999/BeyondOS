// Offline build tool. See docs/filters.md for source URLs and review steps.
const fs = require('node:fs');
const path = require('node:path');

function parseHosts(text) {
  const hosts = new Set();
  for (const line of text.split(/\r?\n/)) {
    const fields = line.split('#', 1)[0].trim().toLowerCase().split(/\s+/);
    if (!['127.0.0.1', '0.0.0.0'].includes(fields[0])) continue;
    for (const host of fields.slice(1)) {
      // Allow only literal ASCII DNS names, never templates or executable text.
      if (host.length > 253 || !/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(host)) continue;
      if (host.split('.').every(part => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
        hosts.add(host);
      }
    }
  }
  return hosts;
}

function combine(...lists) {
  const hosts = new Set(lists.flatMap(list => [...list]));
  return [...hosts].filter(host => {
    const labels = host.split('.');
    return !labels.some((_, i) => i > 0 && hosts.has(labels.slice(i).join('.')));
  }).sort();
}

if (require.main === module) {
  if (process.argv.length !== 4) {
    throw new Error('Usage: node scripts/compile-filters.cjs adaway.txt lowe.txt');
  }
  const lists = process.argv.slice(2).map(file => parseHosts(fs.readFileSync(file, 'utf8')));
  if (lists.some(list => list.size < 1000)) throw new Error('Incomplete input. Check both hosts files.');
  const domains = combine(...lists);
  const target = path.join(__dirname, '..', 'browser', 'filter.js');
  const previous = fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n');
  const block = /(?<=new Set\(`\n)[^\x60]+(?=\n`\.trim\(\))/;
  if (!block.test(previous)) throw new Error('Missing filter data block');
  const output = previous.replace(block, domains.join('\n'));
  fs.writeFileSync(target, output);
  console.log('Compiled', domains.length, 'unique domain rules from', lists.map(list => list.size));
}

module.exports = { parseHosts, combine };
