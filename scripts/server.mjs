import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { apiHandler } from './api.mjs';
import { syncEvents } from './indexer.mjs';
const root = resolve('dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json',
};
const app = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      req.url = url.pathname.slice(4) + url.search;
      return await apiHandler(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.end();
      return;
    }
    const path = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (path !== root && !path.startsWith(root + sep)) {
      res.statusCode = 403;
      res.end();
      return;
    }
    let file = path === root ? resolve(root, 'index.html') : path;
    let data;
    try {
      data = await readFile(file);
    } catch {
      if (extname(file)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      file = resolve(root, 'index.html');
      data = await readFile(file);
    }
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream');
    res.setHeader(
      'Cache-Control',
      url.pathname.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
    );
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.statusCode = 500;
    res.end('CareSplit is temporarily unavailable.');
  }
});
const port = Number(process.env.PORT || 5173),
  host = process.env.HOST || '127.0.0.1';
app.on('error', (e) => {
  if (e.code === 'EADDRINUSE')
    console.error(
      `Port ${port} is already in use. Stop the other server or set PORT to a free port, then run npm start again.`,
    );
  else console.error('CareSplit server error:', e.message);
  process.exit(1);
});
app.listen(port, host, () =>
  console.log(`CareSplit production server · TESTNET · http://${host}:${port}`),
);
const tick = async () => {
  try {
    const d = JSON.parse(await readFile('public/deployment.json', 'utf8'));
    await syncEvents(d);
  } catch (e) {
    console.error('Activity sync:', e.message);
  }
};
void tick();
const timer = setInterval(() => void tick(), 10000);
timer.unref();
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    clearInterval(timer);
    app.close(() => process.exit(0));
  });
