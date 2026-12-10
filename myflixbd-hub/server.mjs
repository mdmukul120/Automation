import http from 'node:http';
import { readFile } from 'node:fs/promises';
import handler from './api/index.mjs';
const files = new Map([['/', ['index.html','text/html']], ['/app.js',['app.js','text/javascript']], ['/style.css',['style.css','text/css']]]);
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://catalog.local');
  if (url.pathname.startsWith('/api/')) return handler(req, res);
  const file = files.get(url.pathname);
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  try { res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8`, 'X-Content-Type-Options': 'nosniff' }); res.end(await readFile(new URL(`public/${file[0]}`, import.meta.url))); }
  catch { res.writeHead(500); res.end('Unable to load page'); }
});
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log(`Catalog listening on 0.0.0.0:${process.env.PORT || 3000}`));
