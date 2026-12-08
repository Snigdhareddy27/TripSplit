const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const L = require('./logic');
const url = process.env.DATABASE_URL, file = path.join(__dirname, 'data.json');
if (!url && (process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === 'production')) throw new Error('Set DATABASE_URL: file storage is for local testing only');
const pool = url ? new (require('pg').Pool)({ connectionString: url }) : null;
const local = !pool && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
const save = () => fs.writeFileSync(file, JSON.stringify(local));

async function create(t) {
  const code = crypto.randomBytes(5).toString('hex');
  if (pool) await pool.query('insert into trips values ($1,$2)', [code, t]);
  else { local[code] = t; save(); }
  return { code, token: t.members[0].token };
}
// Row lock makes simultaneous edits run one after another, so none is lost.
async function withTrip(code, fn) {
  if (!pool) {
    L.need(Object.hasOwn(local, code), 'Trip not found');
    const t = structuredClone(local[code]), out = fn(t); local[code] = t; save(); return out;
  }
  const c = await pool.connect();
  try {
    await c.query('begin');
    const { rows } = await c.query('select data from trips where code=$1 for update', [code]);
    L.need(rows[0], 'Trip not found');
    const t = rows[0].data, before = t.version, out = fn(t);
    if (t.version !== before) await c.query('update trips set data=$2 where code=$1', [code, t]);
    await c.query('commit'); return out;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
http.createServer(async (req, res) => {
  const send = (status, body, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
  try {
    const p = new URL(req.url, 'http://x').pathname;
    if (!p.startsWith('/api/')) return send(200, fs.readFileSync(path.join(__dirname, 'public/index.html')), 'text/html; charset=utf-8');
    if (p === '/api/health') return send(200, { storage: pool ? 'postgres' : 'file' });
    let raw = ''; for await (const chunk of req) { raw += chunk; L.need(raw.length < 1e5, 'Request too large'); }
    const body = raw ? JSON.parse(raw) : {}, [, , root, code, op] = p.split('/');
    if (req.method === 'POST' && root === 'demo') return send(200, await create(L.demo()));
    if (req.method === 'POST' && root === 'trips' && !code) return send(200, await create(L.newTrip(body)));
    L.need(root === 'trips' && code, 'Not found');
    if (req.method === 'POST' && op === 'join') return send(200, await withTrip(code, t => ({ code, token: L.join(t, body.you).token })));
    send(200, await withTrip(code, t => {
      const me = t.members.find(m => m.token === req.headers['x-token']);
      L.need(me, 'Join this trip first');
      if (req.method === 'POST') L.act(t, me, body);
      return L.view(t, me);
    }));
  } catch (e) {
    if (!e.status) console.error(e);
    send(e.status || 500, { error: e.status ? e.message : 'Server error. Try again' });
  }
}).listen(process.env.PORT || 3000, async () => {
  if (pool) await pool.query('create table if not exists trips(code text primary key, data jsonb not null)');
  console.log('TripSplit running on port ' + (process.env.PORT || 3000));
});
