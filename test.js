const base = (process.argv[2] || 'http://localhost:3000').replace(/\/$/, '');
async function api(path, body, token = '') {
  const r = await fetch(base + '/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'x-token': token }, body: body && JSON.stringify(body) });
  return { ok: r.ok, ...(await r.json()) };
}
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) process.exitCode = 1; };
(async () => {
  console.log('Storage:', (await api('health')).storage);
  const trip = { name: 'Test', you: 'A', origin: 'X', destination: 'Y', start: '2026-12-01', end: '2026-12-06' };
  const a = await api('trips', trip), p = 'trips/' + a.code;
  const b = await api(p + '/join', { you: 'B' });
  await api(p + '/act', { type: 'setMember', id: (await api(p, null, b.token)).me, role: 'member' }, a.token);
  const v = await api(p, null, a.token);
  const exp = date => ({ type: 'saveExpense', title: 't', amount: 10, category: 'food', date, payer: v.me, shares: { [v.me]: 0 } });
  const jobs = [];
  for (let i = 0; i < 10; i++) for (const t of [a.token, b.token]) jobs.push(api(p + '/act', exp('2026-12-02'), t));
  for (const t of [a.token, b.token]) jobs.push(api(p + '/act', { type: 'addStop', name: 'S', after: v.stops[0].id }, t));
  const done = await Promise.all(jobs), end = await api(p, null, a.token);
  check('all simultaneous requests succeeded', done.every(r => r.ok));
  check('20 expenses kept', end.expenses.length === 20);
  check('both new stops kept', end.stops.length === 4);
  for (const d of ['2026-99-99', '2026-02-30', '2026-11-30', '2026-12-07'])
    check('expense dated ' + d + ' rejected', !(await api(p + '/act', exp(d), a.token)).ok);
  check('impossible trip date rejected', !(await api('trips', { ...trip, end: '2026-12-32' })).ok);
  check('demo trip opens', (await api('demo', {})).ok);
})();
