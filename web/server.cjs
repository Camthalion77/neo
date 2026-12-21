'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { createLibrary } = require('./library.cjs');
const source = path.resolve(__dirname, '..');
const mime = { '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.css':'text/css; charset=utf-8', '.html':'text/html; charset=utf-8', '.png':'image/png', '.jpg':'image/jpeg', '.svg':'image/svg+xml', '.woff':'font/woff', '.woff2':'font/woff2', '.ttf':'font/ttf', '.otf':'font/otf', '.wasm':'application/wasm', '.txt':'text/plain; charset=utf-8' };
const localeCodes = () => fs.readdirSync(path.join(source, 'locales')).map(f => f.match(/^([a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*)\.json$/)?.[1]).filter(Boolean);
function locale(code) {
  if (!localeCodes().includes(code)) return {};
  return JSON.parse(fs.readFileSync(path.join(source, 'locales', code + '.json'), 'utf8'));
}
function configuration(req) {
  const wanted = /(?:^|;\s*)neo_locale=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || process.env.NEO_LANGUAGE || 'el';
  const codes = localeCodes();
  const chosen = codes.includes(wanted) ? wanted : 'en';
  const dict = { ...locale(chosen.split('-')[0]), ...locale(chosen) };
  const list = codes.map(code => ({ code, name: locale(code)._meta?.name || code }));
  if (!list.some(x => x.code === 'en')) list.push({ code: 'en', name: 'English' });
  return { i18n: { locale: chosen, dict, base: locale('en') }, languages: list, version: require('../package.json').version };
}
function staticPath(url) {
  if (['/styles.css','/i18n.js','/covers.js','/manuscript.js','/whats-new.json','/web/bridge.js','/web/menu.js','/web/web.css','/build/icon.png'].includes(url)) return path.join(source, url);
  if (url === '/jszip.min.js') return path.join(source, 'node_modules/jszip/dist/jszip.min.js');
  if (url === '/pocket-spell.js' || /^\/(?:dict|hunspell)\/[a-zA-Z0-9_./-]+$/.test(url)) return path.join(source, 'pocket/www', url);
  if (/^\/(?:app|fonts|locales|print)\/[a-zA-Z0-9_./-]+$/.test(url)) return path.join(source, url);
  return null;
}
function createServer({ directory, username, password, tls, port = 8096, leaseMs = 45000 }) {
  if (!username || !password || password.length < 12 || password.startsWith('CHANGE_ME') || username.includes(':')) throw new Error('NEO_USERNAME and a unique password of at least 12 characters are required');
  const api = createLibrary(directory);
  const expected = crypto.createHash('sha256').update(username + ':' + password).digest();
  let lease = null;
  const handler = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    const raw = req.headers.authorization || '';
    const actual = crypto.createHash('sha256').update(raw.startsWith('Basic ') ? Buffer.from(raw.slice(6), 'base64') : '').digest();
    if (!crypto.timingSafeEqual(expected, actual)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="NEO Web", charset="UTF-8"' }); res.end('Authentication required'); return;
    }
    const send = (status, data, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'Content-Type': type });
      res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
    };
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (url.split('/').some(s => s === '..' || s === '.') || url.includes('\\')) return send(400, { error: 'Invalid path' });
      if (req.method === 'POST' && url === '/api') {
        const client = req.headers['x-neo-client'];
        if (typeof client !== 'string' || !/^[a-f0-9]{32}$/.test(client) ||
            req.headers['sec-fetch-site'] === 'cross-site' || !/^application\/json(?:;|$)/.test(req.headers['content-type'] || '')) return send(403, { error: 'Invalid request' });
        const data = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 32 * 1024 * 1024) return send(413, { error: 'Request too large' });
          data.push(chunk);
        }
        const { method, args } = JSON.parse(Buffer.concat(data).toString('utf8'));
        if (!Array.isArray(args) || (method !== 'heartbeat' && !Object.hasOwn(api, method))) return send(400, { error: 'Unsupported operation' });
        const now = Date.now();
        if (lease && lease.client !== client && lease.until > now) return send(409, { error: 'Another NEO Web tab is active. Close it and wait 45 seconds before continuing.' });
        lease = { client, until: now + leaseMs };
        const result = method === 'heartbeat' ? true : await api[method](...args);
        return send(200, { result: result ?? null });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'Method not allowed' });
      if (url.startsWith('/covers/')) {
        const parts = url.slice(8).split('/');
        if (parts.length !== 2) return send(404, { error: 'Not found' });
        const cover = api.readCover(parts[0], parts[1]);
        if (!cover) return send(404, { error: 'Not found' });
        return send(200, Buffer.from(cover.base64, 'base64'), cover.mime);
      }
      if (url === '/' || url === '/index.html') {
        const page = fs.readFileSync(path.join(source, 'index.html'), 'utf8')
          .replace(/<meta http-equiv="Content-Security-Policy"[^>]+>/, '')
          .replace('<title>NEO</title>', '<meta name="viewport" content="width=device-width, initial-scale=1"><title>NEO Web</title><link rel="icon" href="/build/icon.png">')
          .replace('<link rel="stylesheet" href="styles.css" />', '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/web/web.css">')
          .replace('<script src="i18n.js"></script>', '<script src="/web/config.js"></script><script src="/jszip.min.js"></script><script src="/web/bridge.js"></script><script src="i18n.js"></script>')
          .replace('</body>', '<script src="/web/menu.js"></script></body>');
        return send(200, page, mime['.html']);
      }
      if (url === '/web/config.js') return send(200, 'window.NEO_WEB_CONFIG = ' + JSON.stringify(configuration(req)) + ';', mime['.js']);
      const file = staticPath(url);
      if (!file || !file.startsWith(source + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch (e) {
      console.error('NEO Web request:', e.message);
      if (!res.headersSent) send(500, { error: 'NEO could not complete this operation. Check the server log.' });
      else res.end();
    }
  };
  return tls ? https.createServer(tls, handler) : http.createServer(handler);
}
if (require.main === module) {
  const port = Number(process.env.NEO_PORT || 8096);
  const directory = process.env.NEO_LIBRARY || '/data/library';
  const tls = { key: fs.readFileSync(process.env.NEO_TLS_KEY || '/data/tls/key.pem'), cert: fs.readFileSync(process.env.NEO_TLS_CERT || '/data/tls/cert.pem') };
  createServer({ directory, username: process.env.NEO_USERNAME || 'camthalion', password: process.env.NEO_PASSWORD, tls, port }).listen(port, '0.0.0.0', () => console.log('NEO Web listening via HTTPS on port ' + port));
}
module.exports = { createServer };
