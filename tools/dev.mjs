// Local copy of the live site: serves site/ with the short addresses from vercel.json and runs api/t.mjs.
//   node tools/dev.mjs        then open http://localhost:5173
// Visits and errors from here are saved as "dev", so they never mix with the real numbers on /admin.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/t.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), site = path.join(root, 'site');
const { rewrites } = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain', '.svg': 'image/svg+xml' };
http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  if (pathname === '/api/t') {
    let body = '';
    for await (const c of req) body += c;
    req.body = body;
    res.status = (n) => { res.statusCode = n; return res; };
    return handler(req, res);
  }
  let p = rewrites.find((r) => r.source === pathname)?.destination || decodeURIComponent(pathname);
  if (p.endsWith('/')) p += 'index.html';
  let file = path.join(site, p), code = 200;
  if (!file.startsWith(site) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { file = path.join(site, '404.html'); code = 404; }
  res.writeHead(code, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  // http://localhost:5173/?nowebgl shows what someone sees when their device can't draw the 3D map
  if (searchParams.has('nowebgl')) return res.end(fs.readFileSync(file, 'utf8').replace('<head>', '<head><script>HTMLCanvasElement.prototype.getContext = () => null</script>'));
  fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT || 5173, 'localhost', () => console.log('http://localhost:' + (process.env.PORT || 5173)));
