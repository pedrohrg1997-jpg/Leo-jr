// Servidor do Leo jr: entrega os arquivos de publico/ (sem banco, sem guardar nada de quem usa). Node puro, sem dependências.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import path from 'node:path';

const PORTA = Number(process.env.PORT || 4140);
const RAIZ = path.join(path.dirname(new URL(import.meta.url).pathname), 'publico');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const cache = new Map();

const servidor = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/saude') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const arq = path.normalize(path.join(RAIZ, rel));
  if (!arq.startsWith(RAIZ + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const st = await stat(arq);
    let c = cache.get(arq);
    if (!c || c.m !== st.mtimeMs) { const b = await readFile(arq); c = { m: st.mtimeMs, b, z: gzipSync(b) }; cache.set(arq, c); }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream', 'Cache-Control': arq.endsWith('.html') ? 'no-cache' : 'public, max-age=300', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), Vary: 'Accept-Encoding' });
    res.end(req.method === 'HEAD' ? undefined : gz ? c.z : c.b);
  } catch { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado'); }
});
servidor.listen(PORTA, process.env.HOST || '0.0.0.0', () => console.log(`leo-jr na porta ${PORTA}`));
