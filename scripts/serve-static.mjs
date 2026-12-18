// Minimal static file server for local development and Playwright tests.
// Usage: node scripts/serve-static.mjs [port]
//        node scripts/serve-static.mjs <port> --http2 <key.pem> <cert.pem>
// --http2 serves HTTPS with HTTP/2 like GitHub Pages: all requests share one connection. Over plain
// HTTP/1.1 Chromium opens at most 6 connections per host, which distorts measurements with latency.
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const http2Index = process.argv.indexOf('--http2');
const TLS = http2Index === -1 ? null : {
  key: readFileSync(process.argv[http2Index + 1]),
  cert: readFileSync(process.argv[http2Index + 2])
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.gpx': 'application/gpx+xml; charset=utf-8'
};

async function handle(req, res) {
  try {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    let filePath = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    let info = await stat(filePath).catch(() => null);
    if (info?.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      info = await stat(filePath).catch(() => null);
    }
    if (!info?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': info.size,
      'Cache-Control': 'no-cache'
    });
    createReadStream(filePath).pipe(res);
  } catch (err) {
    res.writeHead(500).end(String(err?.message || err));
  }
}

const server = TLS ? createSecureServer({ ...TLS, allowHTTP1: true }, handle) : createServer(handle);
server.listen(PORT, () => {
  console.log(`Serving ${ROOT} at ${TLS ? 'https' : 'http'}://localhost:${PORT}/${TLS ? ' (HTTP/2)' : ''}`);
});
