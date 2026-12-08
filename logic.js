const crypto = require('crypto');
const MODES = ['car/cab','bus','train','flight','bike','walking'];
const CATS = ['stay','food','transport','activities','shopping','other'];
const id = () => crypto.randomBytes(6).toString('hex');
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0,10); // IST
const need = (ok, msg) => { if (!ok) throw Object.assign(new Error(msg), { status: 400 }); };
const text = (v, label, max = 80) => { v = String(v ?? '').trim(); need(v && v.length <= max, `Enter a valid ${label}`); return v; };
const real = v => { const d = new Date(v + 'T00:00:00Z'); return typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(d) && d.toISOString().slice(0,10) === v; };
const date = v => { need(real(v), 'Pick a valid date'); return v; };
const when = v => { if (!v) return ''; need(typeof v === 'string' && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(v) && real(v.slice(0,10)), 'Enter a valid arrival or departure time'); return v; };
const paise = v => { const n = Math.round(Number(v) * 100); need(Number.isSafeInteger(n) && n >= 0 && n <= 1e11, 'Enter a valid amount'); return n; };
const eligible = (m, d) => (!m.from || d >= m.from) && (!m.left || d <= m.left);
const equal = (total, ids) => Object.fromEntries(ids.map((x, i) => [x, Math.floor(total / ids.length) + (i < total % ids.length ? 1 : 0)]));
const member = (name, role = 'member', from = '') => ({ id: id(), token: id() + id(), name: text(name, 'name', 30), role, from, left: '', joinedAt: new Date().toISOString() });
const stop = (a) => ({ id: id(), name: text(a.name, 'stop name'), arrive: when(a.arrive), depart: when(a.depart), stay: String(a.stay || '').slice(0,40), notes: String(a.notes || '').slice(0,300), mode: MODES.includes(a.mode) ? a.mode : 'car/cab' });

function settings(t, a) {
  t.name = text(a.name, 'trip name');
  t.start = date(a.start); t.end = date(a.end);
  need(t.start <= t.end, 'End date must be on or after start date');
  need(!t.expenses.some(e => e.date < t.start || e.date > t.end), 'Some expenses fall outside these dates. Edit them first');
}
function newTrip(a) {
  const t = { members: [member(a.you, 'admin')], expenses: [], closed: false, version: 1 };
  settings(t, a);
  t.currency = String(a.currency || 'INR').toUpperCase(); need(/^[A-Z]{3}$/.test(t.currency), 'Currency must be a 3-letter code');
  t.stops = [stop({ name: a.origin }), stop({ name: a.destination })];
  return t;
}
function join(t, name) {
  need(!t.closed, 'This trip is closed');
  const d = today(), m = member(name, 'member', d > t.start ? d : '');
  need(!t.members.some(x => x.name.toLowerCase() === m.name.toLowerCase()), 'That name is already taken');
  t.members.push(m); t.version++;
  return m;
}
function act(t, me, a) {
  const admin = me.role === 'admin';
  const adminOnly = () => need(admin, 'Only the trip admin can do this');
  const find = (list, key) => { const x = list.find(y => y.id === key); need(x, 'Item no longer exists. Refresh and retry'); return x; };
  need(!me.left || me.left >= today(), 'You have left this trip, so it is read-only for you');
  need(!t.closed || a.type === 'reopen', 'Trip is closed');
  if (a.type === 'addStop') {
    const after = t.stops.findIndex(s => s.id === a.after);
    need(after >= 0 && after < t.stops.length - 1, 'Choose where to add the stop');
    t.stops.splice(after + 1, 0, stop(a));
  } else if (a.type === 'editStop') {
    const s = find(t.stops, a.id); Object.assign(s, stop({ ...a, mode: s.mode }), { id: s.id });
  } else if (a.type === 'mode') {
    need(MODES.includes(a.mode), 'Unknown travel mode'); find(t.stops, a.id).mode = a.mode;
  } else if (a.type === 'moveStop') {
    const i = t.stops.indexOf(find(t.stops, a.id)), j = i + (a.by < 0 ? -1 : 1);
    if (t.stops[j]) [t.stops[i], t.stops[j]] = [t.stops[j], t.stops[i]];
  } else if (a.type === 'delStop') {
    need(t.stops.length > 2, 'A route needs at least two stops'); t.stops.splice(t.stops.indexOf(find(t.stops, a.id)), 1);
  } else if (a.type === 'saveExpense') {
    const old = a.id ? find(t.expenses, a.id) : null;
    need(!old || admin || old.by === me.id, 'Only the admin or its creator can edit this');
    const amount = paise(a.amount), d = date(a.date), ids = [...new Set(Object.keys(a.shares || {}))];
    need(d >= t.start && d <= t.end, `Expense date must be between ${t.start} and ${t.end}`);
    need(amount > 0, 'Amount must be above zero'); need(ids.length, 'Select at least one person');
    ids.forEach(x => { const m = find(t.members, x); need(admin || eligible(m, d), `${m.name} was not on the trip that day. Ask the admin to include them`); });
    need(CATS.includes(a.category), 'Pick a category');
    const split = a.split === 'exact' ? 'exact' : 'equal';
    const shares = split === 'equal' ? equal(amount, ids) : Object.fromEntries(ids.map(x => [x, paise(a.shares[x])]));
    need(Object.values(shares).reduce((s, v) => s + v, 0) === amount, 'Exact amounts must add up to the total');
    const e = { id: old?.id || id(), by: old?.by || me.id, title: text(a.title, 'title'), amount, date: d, category: a.category, payer: find(t.members, a.payer).id, split, shares, fixed: !!a.fixed };
    if (old) t.expenses[t.expenses.indexOf(old)] = e; else t.expenses.push(e);
  } else if (a.type === 'delExpense') {
    const e = find(t.expenses, a.id); need(admin || e.by === me.id, 'Only the admin or its creator can delete this');
    t.expenses.splice(t.expenses.indexOf(e), 1);
  } else if (a.type === 'setMember') {
    adminOnly(); const m = find(t.members, a.id);
    const from = a.from ? date(a.from) : '', left = a.left ? date(a.left) : '';
    need(!from || !left || from <= left, 'Leave date is before join date');
    for (const e of t.expenses) {
      const out = (left !== m.left && left && e.date > left) || (from !== m.from && from && e.date < from);
      if (!out || e.fixed || !(m.id in e.shares)) continue;
      const rest = Object.keys(e.shares).filter(x => x !== m.id);
      need(e.split === 'equal' && rest.length, `Edit "${e.title}" first: its split includes ${m.name}`);
      e.shares = equal(e.amount, rest);
    }
    Object.assign(m, { from, left, role: a.role === 'admin' ? 'admin' : 'member' });
    need(t.members.some(x => x.role === 'admin' && !x.left), 'The trip needs an active admin');
  } else if (a.type === 'settings') { adminOnly(); settings(t, a); }
  else if (a.type === 'close' || a.type === 'reopen') { adminOnly(); t.closed = a.type === 'close'; }
  else need(false, 'Unknown action');
  t.version++;
}
// Fewest payments: split people into as many zero-sum groups as possible (exact up to 16 people).
function settle(net) {
  const p = Object.entries(net).filter(([, v]) => v), n = p.length;
  let groups = [p];
  if (n && n <= 16) {
    const sum = Array(1 << n).fill(0), best = Array(1 << n).fill(0);
    for (let m = 1; m < 1 << n; m++) {
      sum[m] = sum[m & (m - 1)] + p[31 - Math.clz32(m & -m)][1];
      for (let i = 0; i < n; i++) if (m >> i & 1) best[m] = Math.max(best[m], best[m ^ (1 << i)]);
      if (!sum[m]) best[m]++;
    }
    groups = []; let g = [];
    for (let m = (1 << n) - 1; m;) {
      const want = best[m] - (sum[m] ? 0 : 1);
      const i = p.findIndex((_, k) => m >> k & 1 && best[m ^ (1 << k)] === want);
      g.push(p[i]); m ^= 1 << i;
      if (!sum[m]) { groups.push(g); g = []; }
    }
  }
  return groups.flatMap(g => {
    const owe = g.filter(x => x[1] < 0).map(([k, v]) => [k, -v]), get = g.filter(x => x[1] > 0).map(x => [...x]), out = [];
    for (let i = 0, j = 0; i < owe.length && j < get.length;) {
      const amount = Math.min(owe[i][1], get[j][1]);
      out.push({ from: owe[i][0], to: get[j][0], amount });
      if (!(owe[i][1] -= amount)) i++;
      if (!(get[j][1] -= amount)) j++;
    }
    return out;
  });
}
function view(t, me) {
  const paid = {}, used = {}, net = {};
  t.members.forEach(m => paid[m.id] = used[m.id] = 0);
  t.expenses.forEach(e => { paid[e.payer] += e.amount; for (const [k, v] of Object.entries(e.shares)) used[k] += v; });
  t.members.forEach(m => net[m.id] = paid[m.id] - used[m.id]);
  return { ...t, members: t.members.map(({ token, ...m }) => m), me: me.id, paid, used, net, plan: settle(net), MODES, CATS, today: today() };
}
function demo() {
  const day = n => new Date(Date.parse(today()) + (n - 6) * 86400000).toISOString().slice(0,10);
  const t = newTrip({ name: 'Rajasthan Trip', you: 'Aman', origin: 'Delhi', destination: 'Udaipur', start: day(1), end: day(6) });
  const [a] = t.members, r = member('Riya'), k = member('Karan'), n = member('Neha', 'member', day(4));
  t.members.push(r, k, n);
  const [delhi, udaipur] = t.stops;
  t.stops = [Object.assign(delhi, { mode: 'train' }), stop({ name: 'Jaipur' }), stop({ name: 'Ajmer' }), stop({ name: 'Pushkar', mode: 'bus' }), udaipur];
  const add = (title, amount, d, category, payer, who, fixed) => act(t, a, { type: 'saveExpense', title, amount, date: day(d), category, payer: payer.id, shares: Object.fromEntries(who.map(m => [m.id, 0])), fixed });
  add('Jaipur hotel', 9000, 1, 'stay', a, [a, r, k], true);
  add('Dinner in Jaipur', 2400, 2, 'food', r, [a, r, k]);
  add('Scooter rental', 1200, 4, 'transport', k, [a, r, k, n]);
  t.members.forEach(m => m.joinedAt = (m.from || day(1)) + 'T03:30:00.000Z');
  return t;
}
module.exports = { newTrip, join, act, view, demo, need };
