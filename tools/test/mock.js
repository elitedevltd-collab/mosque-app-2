// خادم تجربة: ملفات المشروع + محاكي Firebase RTDB (REST + SSE) + محاكي Worker
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.argv[2];
let tree = { mosques: { main: { name: 'مسجد التجربة', lat: 21.5433, lng: 39.1728, radiusM: 500, iqama: { enabled: true, fajr: 25, dhuhr: 20, asr: 20, maghrib: 10, isha: 20 } } },
  plans: { main: { status: 'trial', tier: 'trial', until: Date.now() + 14 * 86400000 } },
  userMosques: { u1: { main: true } }, admins: { main: { u1: true } }, superAdmins: { u1: true } };
const listeners = [];
const log = { reads: 0, writes: 0, sseBytes: 0 };
const segs = p => p.split('/').filter(Boolean);
function get(p) { let n = tree; for (const s of segs(p)) { if (n == null || typeof n !== 'object') return null; n = n[s]; } return n === undefined ? null : n; }
function sv(v) { if (v && typeof v === 'object') { if (v['.sv'] === 'timestamp') return Date.now(); const o = {}; for (const k in v) o[k] = sv(v[k]); return o; } return v; }
function set(p, v) {
  const ss = segs(p); if (!ss.length) { tree = v || {}; return; }
  let n = tree; for (const s of ss.slice(0, -1)) { if (typeof n[s] !== 'object' || n[s] === null) n[s] = {}; n = n[s]; }
  if (v === null) delete n[ss[ss.length - 1]]; else n[ss[ss.length - 1]] = v;
}
function send(l, ev, data) { const s = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`; log.sseBytes += s.length; l.res.write(s); }
function notify(base, updates) { // updates: {relKey: value} relative to base
  for (const l of listeners) {
    const L = segs(l.path).join('/');
    const patchData = {};
    for (const [k, v] of Object.entries(updates)) {
      const full = segs(base + '/' + k).join('/');
      if (full === L || L.startsWith(full + '/')) send(l, 'put', { path: '/', data: get(L) });
      else if (full.startsWith(L + '/')) {
        const rel = full.slice(L.length + 1);
        if (!rel.includes('/')) patchData[rel] = v; else send(l, 'put', { path: '/' + rel, data: v });
      }
    }
    if (Object.keys(patchData).length) send(l, 'patch', { path: '/', data: patchData });
  }
}
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (u.pathname === '/worker') {
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      const { texts, to } = JSON.parse(b); const tr = {};
      if (!(req.headers.authorization || '').startsWith('Bearer tok')) { res.writeHead(401, cors); return res.end('{}'); }
      for (const l of to) tr[l] = texts.map(t => `[${l}] ${t.slice(0, 60)}`);
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify({ translations: tr, billedChars: texts.join('').length * to.length }));
    }); return;
  }
  if (u.pathname.startsWith('/db/')) {
    const p = u.pathname.slice(4).replace(/\.json$/, '');
    if (req.method === 'GET' && (req.headers.accept || '').includes('text/event-stream')) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...cors });
      const l = { path: p, res }; listeners.push(l); send(l, 'put', { path: '/', data: get(p) });
      const ka = setInterval(() => send(l, 'keep-alive', null), 20000);
      req.on('close', () => { clearInterval(ka); listeners.splice(listeners.indexOf(l), 1); });
      return;
    }
    if (req.method === 'GET') { log.reads++; res.writeHead(200, { 'Content-Type': 'application/json', ...cors }); return res.end(JSON.stringify(get(p))); }
    let b = ''; req.on('data', c => b += c); req.on('end', () => {
      if (!u.searchParams.get('auth')) { res.writeHead(401, cors); return res.end('{"error":"Permission denied"}'); }
      log.writes++;
      const body = sv(JSON.parse(b || 'null'));
      if (req.method === 'PUT') { set(p, body); notify(p, { '': body }); }
      else if (req.method === 'PATCH') { for (const [k, v] of Object.entries(body)) set(p + '/' + k, v); notify(p, body); }
      res.writeHead(200, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body));
    }); return;
  }
  if (u.pathname === '/__state') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ tree, log, listeners: listeners.map(l => l.path) })); }
  let f = path.join(ROOT, decodeURIComponent(u.pathname)); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    if (u.pathname === '/js/config.js') d = Buffer.from(d.toString()
      .replace(/databaseURL: "[^"]+"/, 'databaseURL: "http://localhost:8080/db"')
      .replace('REPLACE_WITH_FIREBASE_WEB_API_KEY', 'TESTKEY')
      .replace('translateWorkerUrl: ""', 'translateWorkerUrl: "http://localhost:8080/worker"'));
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d);
  });
}).listen(8080, () => console.log('mock on 8080'));
