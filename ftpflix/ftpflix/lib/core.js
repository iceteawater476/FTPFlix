// Shared logic: directory listing + video streaming for HTTP index pages and real FTP.
const { Writable, Readable } = require('stream');
let ftp; try { ftp = require('basic-ftp'); } catch {}

// Serverless needs short responses; browsers just keep asking for the next range.
const CHUNK = (+process.env.CHUNK_MB || (process.env.VERCEL ? 4 : 0)) * 1e6 || Infinity;
const MIME = { mp4:'video/mp4', m4v:'video/mp4', webm:'video/webm', mkv:'video/x-matroska', mov:'video/quicktime', avi:'video/x-msvideo', ts:'video/mp2t' };
const mime = n => MIME[(n.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
const withSlash = s => s.endsWith('/') ? s : s + '/';
const json = (res, code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };

async function ftpConn(u) {
  if (!ftp) throw new Error('basic-ftp not installed');
  const c = new ftp.Client(30000);
  await c.access({ host: u.hostname, port: +u.port || 21,
    user: decodeURIComponent(u.username || 'anonymous'), password: decodeURIComponent(u.password || 'anonymous@') });
  return c;
}

async function list(raw) {
  const u = new URL(raw);
  if (u.protocol === 'ftp:') {
    const c = await ftpConn(u);
    try {
      const base = new URL(withSlash(u.href));
      const items = await c.list(decodeURIComponent(withSlash(u.pathname)));
      return items.filter(i => i.type === 1 || i.type === 2).map(i => ({
        name: i.name, isDir: i.type === 2, size: i.size,
        url: new URL(encodeURIComponent(i.name) + (i.type === 2 ? '/' : ''), base).href }));
    } finally { c.close(); }
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error('Unsupported protocol');
  const base = new URL(withSlash(u.href));
  const r = await fetch(base.href, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const html = await r.text(), out = [], seen = new Set();
  for (const m of html.matchAll(/href\s*=\s*["']([^"'#]+)["']/gi)) {
    const h = m[1];
    if (h.startsWith('?') || h.startsWith('..')) continue;
    let t; try { t = new URL(h, base); } catch { continue; }
    t.search = '';
    if (!t.href.startsWith(base.href) || t.href === base.href || seen.has(t.href)) continue;
    seen.add(t.href);
    const isDir = t.pathname.endsWith('/');
    let name = t.pathname.split('/').filter(Boolean).pop() || '';
    try { name = decodeURIComponent(name); } catch {}
    out.push({ name, isDir, url: t.href });
  }
  return out;
}

async function stream(req, res, raw) {
  const u = new URL(raw);
  const name = decodeURIComponent(u.pathname.split('/').pop());
  const rangeHdr = req.headers.range;

  if (u.protocol === 'ftp:') {
    const c = await ftpConn(u), p = decodeURIComponent(u.pathname);
    const size = await c.size(p);
    let start = 0, end = size - 1;
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHdr || '');
    if (m) {
      if (m[1] !== '') { start = +m[1]; if (m[2] !== '') end = Math.min(+m[2], size - 1); }
      else start = Math.max(0, size - +m[2]);
    }
    end = Math.min(end, start + CHUNK - 1);
    const partial = !!m || end < size - 1;
    const h = { 'Content-Type': mime(name), 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 };
    if (partial) h['Content-Range'] = `bytes ${start}-${end}/${size}`;
    res.writeHead(partial ? 206 : 200, h);
    let left = end - start + 1;
    const sink = new Writable({ write(ch, _, cb) {
      if (left <= 0) return cb();
      const b = ch.length > left ? ch.subarray(0, left) : ch; left -= b.length;
      if (left <= 0) { res.end(b); c.close(); return cb(); }
      res.write(b) ? cb() : res.once('drain', cb);
    } });
    res.on('close', () => c.close());
    c.downloadTo(sink, p, start).catch(() => {});
    return;
  }

  if (!/^https?:$/.test(u.protocol)) throw new Error('Unsupported protocol');
  const ac = new AbortController();
  res.on('close', () => ac.abort());
  let range = rangeHdr;
  if (CHUNK < Infinity) {
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHdr || 'bytes=0-');
    if (m && m[1] !== '') {
      const s = +m[1], e = m[2] === '' ? s + CHUNK - 1 : Math.min(+m[2], s + CHUNK - 1);
      range = `bytes=${s}-${e}`;
    }
  }
  const headers = { 'User-Agent': 'Mozilla/5.0' };
  if (range) headers.Range = range;
  const r = await fetch(u.href, { headers, signal: ac.signal });
  const h = { 'Accept-Ranges': 'bytes', 'Content-Type': mime(name) };
  for (const k of ['content-length', 'content-range']) if (r.headers.get(k)) h[k] = r.headers.get(k);
  res.writeHead(r.status, h);
  Readable.fromWeb(r.body).on('error', () => res.destroy()).pipe(res);
}

// Single entry point used by both api/*.js (Vercel) and server.js (local).
async function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  try {
    const key = process.env.ACCESS_KEY;
    if (key && (req.headers['x-key'] || u.searchParams.get('k')) !== key) return json(res, 401, { error: 'Access key required' });
    const target = u.searchParams.get('url');
    if (!target) return json(res, 400, { error: 'Missing url' });
    if (u.pathname.endsWith('/list')) return json(res, 200, await list(target));
    if (u.pathname.endsWith('/stream')) return await stream(req, res, target);
    json(res, 404, { error: 'Not found' });
  } catch (e) {
    if (!res.headersSent) json(res, 500, { error: String(e.message || e) }); else res.destroy();
  }
}
module.exports = { handle };
