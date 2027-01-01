// Serves public/ the way Cloudflare does: with the headers of public/_headers, 404.html for what is not there, and
// a redirect from /games/tumblefire to /games/tumblefire/.
// By itself it is a preview: node tests/serve.js [port]
'use strict';
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2',
};

function readRules() {
  const rules = [];
  for (const line of fs.readFileSync(path.join(PUBLIC, '_headers'), 'utf8').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const pattern = line.trim().split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
      rules.push({ pattern: new RegExp(`^${pattern}$`), headers: [] });
    } else {
      const [, name, value] = line.match(/^\s+([^:\s]+):\s*(.+?)\s*$/);
      rules.at(-1).headers.push([name.toLowerCase(), value]);
    }
  }
  return rules;
}

function headersFor(pathname) {
  const headers = {};
  for (const rule of readRules().filter((r) => r.pattern.test(pathname))) {
    // Cloudflare joins the values if several rules set the same header.
    for (const [name, value] of rule.headers) headers[name] = headers[name] ? `${headers[name]}, ${value}` : value;
  }
  return headers;
}

function start(port = 0) {
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    let file = path.join(PUBLIC, path.normalize(decodeURIComponent(pathname)));
    if (pathname.endsWith('/')) file = path.join(file, 'index.html');
    else if (file.startsWith(PUBLIC) && fs.existsSync(path.join(file, 'index.html'))) {
      response.writeHead(308, { ...headersFor(pathname), location: `${pathname}/` }).end();
      return;
    }
    let status = 200;
    if (pathname === '/_headers' || !file.startsWith(PUBLIC) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      file = path.join(PUBLIC, '404.html');
      status = 404;
    }
    response.writeHead(status, { ...headersFor(pathname), 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    response.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

module.exports = { start, headersFor, PUBLIC };
if (require.main === module) start(Number(process.argv[2]) || 8080).then(({ origin }) => console.log(`${origin}/`));
