'use strict';
// A small server for controlling the panel from another computer.
// It is reachable only from this computer (127.0.0.1). Outside connections come through an SSH tunnel,
// and every request must also carry the key from the file. No new port is opened in the firewall.
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const PORT = 43880;
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const PUBLIC = [path.join(ROOT, 'ui'), path.join(ROOT, 'node_modules', 'htm'), path.join(ROOT, 'node_modules', '@fontsource-variable')];

function loadToken(file) {
  try {
    const token = fs.readFileSync(file, 'utf8').trim();
    if (/^[0-9a-f]{64}$/.test(token)) return token;
  } catch { /* first start */ }
  const token = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return token;
}

class Remote {
  constructor({ dir, port = PORT, state, call }) {
    this.port = port;
    this.state = state;
    this.call = call;
    this.token = loadToken(path.join(dir, 'remote.key'));
    this.clients = new Set();
    this.server = http.createServer((req, res) => this.handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }));
    this.server.on('error', error => console.error('[remote]', error.message));
  }

  start() {
    return new Promise(resolve => {
      this.server.once('error', () => resolve(false));
      this.server.listen(this.port, '127.0.0.1', () => {
        this.port = this.server.address().port;
        this.beat = setInterval(() => this.write('\n'), 20000);
        resolve(true);
      });
    });
  }

  send(type, ...data) {
    if (!this.clients.size) return;
    const line = `${JSON.stringify([type, ...data])}\n`;
    this.write(line);
  }

  // A window that stops reading (a sleeping computer) is dropped instead of piling up data in memory. It connects again by itself.
  write(line) {
    for (const res of this.clients) {
      if (res.writableLength > 4 * 1024 * 1024) { this.clients.delete(res); res.destroy(); } else res.write(line);
    }
  }

  allowed(req) {
    const given = Buffer.from(String(req.headers.authorization || ''));
    const expected = Buffer.from(`Bearer ${this.token}`);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
  }

  async handle(req, res) {
    const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' };
    const reply = (status, body = '', type = 'text/plain; charset=utf-8') => { res.writeHead(status, { ...headers, 'content-type': type }); res.end(body); };
    // Keeps out sites that point another domain name at this address.
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '')) return reply(403);
    const { pathname } = new URL(req.url, 'http://127.0.0.1');

    if (req.method === 'GET' && pathname === '/api/stream') {
      if (!this.allowed(req)) return reply(401);
      res.writeHead(200, { ...headers, 'content-type': 'application/x-ndjson; charset=utf-8' });
      res.write(`${JSON.stringify(['init', this.state])}\n`);
      this.clients.add(res);
      req.on('close', () => this.clients.delete(res));
      return undefined;
    }
    if (req.method === 'POST' && pathname === '/api/call') {
      if (!this.allowed(req)) return reply(401);
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1024 * 1024) return reply(413);
        chunks.push(chunk);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { return reply(400); }
      if (!Array.isArray(body) || typeof body[0] !== 'string') return reply(400);
      return reply(200, JSON.stringify(await this.call(...body)), 'application/json');
    }
    if (req.method !== 'GET') return reply(405);
    if (pathname === '/') {
      res.writeHead(302, { ...headers, location: '/ui/index.html' });
      return res.end();
    }
    let file;
    try { file = path.normalize(path.join(ROOT, decodeURIComponent(pathname))); } catch { return reply(400); }
    const type = TYPES[path.extname(file)];
    if (!type || !PUBLIC.some(dir => file.startsWith(dir + path.sep))) return reply(404);
    try { return reply(200, await fs.promises.readFile(file), type); } catch { return reply(404); }
  }

  stop() {
    clearInterval(this.beat);
    for (const res of this.clients) res.end();
    this.server.close();
  }
}

module.exports = { Remote, PORT };
