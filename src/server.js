// COMFY Черга — сервер. Запуск: npm start
const path = require('path');
const express = require('express');
const { db } = require('./db');
const { kyiv, code, token, ApiError, displayName } = require('./util');
const Q = require('./queue');
const push = require('./push');
const { ensureFirstStore, links } = require('./bootstrap');

const PORT = Number(process.env.PORT || 3000);
const PUB = path.join(__dirname, '..', 'public');
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

// ---------- сесія ----------
const COOKIE = 'cq_token';
function getCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function setSession(req, res, tok) {
  const secure = req.secure ? '; Secure' : '';
  res.set('Set-Cookie', `${COOKIE}=${encodeURIComponent(tok)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${3600 * 24 * 400}${secure}`);
}
const userByToken = db.prepare('SELECT * FROM users WHERE token=? AND active=1');
function currentUser(req) {
  const t = getCookie(req, COOKIE);
  return t ? userByToken.get(t) : null;
}
function auth(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Потрібно увійти' });
  req.user = u; next();
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Лише для адміністратора' });
  next();
}
const wrap = fn => async (req, res) => {
  try { res.json(await fn(req, res)); }
  catch (e) {
    if (e instanceof ApiError) return res.status(e.status).json({ error: e.message });
    console.error(e); res.status(500).json({ error: 'Помилка сервера' });
  }
};

// Захист від подвійних натискань: один requestId — один результат.
const getReq = db.prepare('SELECT result FROM requests WHERE id=? AND user_id=?');
const putReq = db.prepare('INSERT OR IGNORE INTO requests(id,user_id,ts,result) VALUES (?,?,?,?)');
function once(req, fn) {
  const rid = String(req.body.rid || '').slice(0, 64);
  if (rid) { const r = getReq.get(rid, req.user.id); if (r) return JSON.parse(r.result); }
  const result = fn();
  if (rid) putReq.run(rid, req.user.id, Date.now(), JSON.stringify(result));
  return result;
}

// Простий ліміт спроб входу
const tries = new Map();
function limitLogin(req) {
  const k = req.ip, t = Date.now();
  const r = (tries.get(k) || []).filter(x => t - x < 10 * 60000);
  if (r.length >= 20) throw new ApiError('Забагато спроб. Спробуй за 10 хвилин.', 429);
  r.push(t); tries.set(k, r);
}

// ---------- realtime (Server-Sent Events) ----------
const streams = new Map(); // storeId -> Set(res)
function openStream(req, res, storeId) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write(`retry: 2000\nevent: v\ndata: ${db.prepare('SELECT version FROM stores WHERE id=?').get(storeId).version}\n\n`);
  if (!streams.has(storeId)) streams.set(storeId, new Set());
  streams.get(storeId).add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); streams.get(storeId)?.delete(res); });
}
function broadcast(storeId) {
  const v = db.prepare('SELECT version FROM stores WHERE id=?').get(storeId).version;
  for (const res of streams.get(storeId) || []) res.write(`event: v\ndata: ${v}\n\n`);
}

const PUSH_TEXT = {
  first: () => ({ title: 'Твоя черга!', body: 'Наступного клієнта зустрічаєш ти', tag: 'queue' }),
  next: n => ({ title: 'Ти наступний', body: `Перед тобою — ${n.aheadName}`, tag: 'queue' }),
};
const userRow = db.prepare('SELECT * FROM users WHERE id=?');
function afterChange(storeId) {
  broadcast(storeId);
  let list = [];
  try { list = Q.computeNotifications(storeId); } catch (e) { console.error(e); }
  for (const n of list) {
    const u = userRow.get(n.user_id);
    if (!u || !u.active) continue;
    if (n.kind === 'next' && !u.notify_next) continue;
    if (process.env.PUSH_DEBUG) console.log('push →', displayName(u), n.kind);
    push.sendToUser(u.id, { ...PUSH_TEXT[n.kind](n), url: '/' }).catch(() => {});
  }
}

// ---------- реєстрація та вхід ----------
app.post('/api/register', wrap((req, res) => {
  limitLogin(req);
  const c = String(req.body.code || '').trim().toUpperCase();
  const first = String(req.body.first_name || '').trim().slice(0, 40);
  const last = String(req.body.last_name || '').trim().slice(0, 40);
  if (!first) throw new ApiError('Вкажи імʼя');
  const store = db.prepare('SELECT * FROM stores WHERE seller_code=? OR admin_code=?').get(c, c);
  if (!store) throw new ApiError('Запрошення недійсне. Попроси нове посилання в адміністратора.', 404);
  const role = store.admin_code === c ? 'admin' : 'seller';
  const tok = token(); const lc = code(8);
  db.prepare('INSERT INTO users(store_id,first_name,last_name,role,token,login_code,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(store.id, first, last, role, tok, lc, Date.now());
  setSession(req, res, tok);
  return { ok: true };
}));

app.post('/api/login', wrap((req, res) => {
  limitLogin(req);
  const c = String(req.body.code || '').replace(/[\s-]/g, '').toUpperCase();
  const u = db.prepare('SELECT * FROM users WHERE login_code=? AND active=1').get(c);
  if (!u) throw new ApiError('Невірний код входу', 404);
  setSession(req, res, u.token);
  return { ok: true };
}));

app.post('/api/logout', (req, res) => {
  res.set('Set-Cookie', `${COOKIE}=; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

app.get('/api/config', (req, res) => res.json({ vapidPublicKey: push.publicKey }));

// ---------- стан і дії продавця ----------
const zonesOfUser = db.prepare('SELECT z.id, z.name FROM user_zones uz JOIN zones z ON z.id=uz.zone_id WHERE uz.user_id=? AND z.active=1');
const subCount = db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?');

function tasksFor(user) {
  const zoneIds = zonesOfUser.all(user.id).map(z => z.id);
  const zl = zoneIds.length ? zoneIds.join(',') : '-1';
  const rows = db.prepare(`SELECT t.*, z.name zone_name FROM tasks t LEFT JOIN zones z ON z.id=t.zone_id
    WHERE t.store_id=? AND t.status!='cancelled' AND (t.assignee_id=? OR t.zone_id IN (${zl}) OR (t.zone_id IS NULL AND t.assignee_id IS NULL))
      AND (t.status IN ('open','taken') OR t.done_at > ?)
    ORDER BY (t.status='done'), t.urgent DESC, t.created_at DESC LIMIT 40`).all(user.store_id, user.id, Date.now() - 24 * 3600e3);
  return rows.map(taskView);
}
function taskView(t) {
  const name = id => { const u = id && userRow.get(id); return u ? displayName(u) : null; };
  return {
    id: t.id, text: t.text, urgent: !!t.urgent, status: t.status, zone_id: t.zone_id, zone_name: t.zone_name || null,
    assignee_id: t.assignee_id, assignee: name(t.assignee_id), created_at: t.created_at, author: name(t.created_by),
    taken_by: name(t.taken_by), taken_at: t.taken_at, done_by: name(t.done_by), done_at: t.done_at, done_note: t.done_note,
  };
}

app.get('/api/state', auth, wrap(req => {
  const { changed } = Q.ensureDay(req.user.store_id);
  if (changed) afterChange(req.user.store_id);
  const s = Q.publicState(req.user.store_id);
  const u = req.user;
  const store = db.prepare('SELECT * FROM stores WHERE id=?').get(u.store_id);
  const all = [...s.queue, ...s.breaks, ...s.ended];
  const mine = all.find(x => x.user_id === u.id) || null;
  let me_entry = null;
  if (mine) {
    me_entry = { status: mine.status, since: mine.since, consult_started: mine.consult_started, priority: mine.priority };
    if (mine.status === 'ready') {
      const ready = s.queue.filter(x => x.status === 'ready');
      me_entry.pos = mine.pos;
      me_entry.ahead = mine.pos - 1;
      me_entry.behind = mine.pos > 1 ? ready[mine.pos - 2].name : null;
    }
    if (mine.status === 'client' && mine.consult_started) {
      me_entry.refuse_until = store.refusal_window > 0 ? mine.consult_started + store.refusal_window * 60000 : null;
    }
  }
  return {
    ...s,
    me: {
      id: u.id, name: displayName(u), first_name: u.first_name, last_name: u.last_name, role: u.role, title: u.title,
      notify_next: !!u.notify_next, login_code: u.login_code, invite: u.role === 'admin' ? store.admin_code : store.seller_code, zones: zonesOfUser.all(u.id), push_devices: subCount.get(u.id).n,
    },
    me_entry,
    tasks: tasksFor(u),
  };
}));

app.get('/api/stream', auth, (req, res) => openStream(req, res, req.user.store_id));

app.post('/api/act', auth, wrap(req => {
  const r = once(req, () => Q.sellerAction(req.user, String(req.body.action), req.body.day));
  afterChange(req.user.store_id);
  return r;
}));

app.post('/api/me', auth, wrap(req => {
  const u = req.user, b = req.body;
  const first = b.first_name !== undefined ? String(b.first_name).trim().slice(0, 40) : u.first_name;
  const last = b.last_name !== undefined ? String(b.last_name).trim().slice(0, 40) : u.last_name;
  if (!first) throw new ApiError('Вкажи імʼя');
  const nn = b.notify_next !== undefined ? (b.notify_next ? 1 : 0) : u.notify_next;
  db.prepare('UPDATE users SET first_name=?, last_name=?, notify_next=? WHERE id=?').run(first, last, nn, u.id);
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(u.store_id);
  broadcast(u.store_id);
  return { ok: true };
}));

// ---------- push ----------
app.post('/api/push/subscribe', auth, wrap(req => {
  const s = req.body.subscription;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) throw new ApiError('Некоректна підписка');
  db.prepare(`INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth`)
    .run(req.user.id, s.endpoint, s.keys.p256dh, s.keys.auth, Date.now());
  return { ok: true };
}));
app.post('/api/push/unsubscribe', auth, wrap(req => {
  db.prepare('DELETE FROM push_subs WHERE endpoint=? AND user_id=?').run(String(req.body.endpoint || ''), req.user.id);
  return { ok: true };
}));
app.post('/api/push/test', auth, wrap(async req => {
  const n = await push.sendToUser(req.user.id, { title: 'COMFY Черга', body: 'Сповіщення працюють 👍', tag: 'test', url: '/' });
  if (!n) throw new ApiError('На цьому акаунті немає підписаних пристроїв');
  return { ok: true, devices: n };
}));

// ---------- завдання (продавець) ----------
function canSeeTask(user, t) {
  if (!t || t.store_id !== user.store_id) return false;
  if (user.role === 'admin') return true;
  if (t.assignee_id) return t.assignee_id === user.id;
  if (t.zone_id) return zonesOfUser.all(user.id).some(z => z.id === t.zone_id);
  return true;
}
app.post('/api/tasks/:id/:op', auth, wrap(req => {
  const t = db.prepare('SELECT * FROM tasks WHERE id=?').get(Number(req.params.id));
  if (!canSeeTask(req.user, t)) throw new ApiError('Завдання не знайдено', 404);
  const nm = displayName(req.user), day = kyiv().day;
  if (req.params.op === 'take') {
    if (t.status !== 'open') throw new ApiError(t.status === 'taken' ? 'Завдання вже взяли' : 'Завдання вже закрите', 409);
    db.prepare("UPDATE tasks SET status='taken', taken_by=?, taken_at=? WHERE id=?").run(req.user.id, Date.now(), t.id);
    Q.log(t.store_id, day, { userId: req.user.id, actorId: req.user.id, type: 'task_take', text: `${nm} — взято завдання: «${t.text.slice(0, 60)}»` });
  } else if (req.params.op === 'done') {
    if (!['open', 'taken'].includes(t.status)) throw new ApiError('Завдання вже закрите', 409);
    const note = String(req.body.note || '').trim().slice(0, 300) || null;
    db.prepare("UPDATE tasks SET status='done', done_by=?, done_at=?, done_note=? WHERE id=?").run(req.user.id, Date.now(), note, t.id);
    Q.log(t.store_id, day, { userId: req.user.id, actorId: req.user.id, type: 'task_done', text: `${nm} — виконано завдання: «${t.text.slice(0, 60)}»` });
    if (t.created_by !== req.user.id) push.sendToUser(t.created_by, { title: '✅ Завдання виконано', body: `${nm}: ${t.text.slice(0, 80)}${note ? ' — ' + note : ''}`, tag: 'task-' + t.id, url: '/admin' }).catch(() => {});
  } else throw new ApiError('Невідома дія');
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(t.store_id);
  broadcast(t.store_id);
  return { ok: true };
}));

// ---------- адмінпанель ----------
const A = express.Router();
A.use(auth, adminOnly);

function dayStats(storeId, day) {
  const users = {};
  const get = id => (users[id] ||= { clients: 0, refused: 0, consultMs: 0, doneCount: 0, breakMs: 0, lunchMs: 0, smokeMs: 0 });
  for (const c of db.prepare('SELECT * FROM consults WHERE store_id=? AND day=?').all(storeId, day)) {
    const s = get(c.user_id);
    if (c.result === 'refused') s.refused++; else s.clients++;
    if (c.result === 'done' && c.ended_at) { s.consultMs += c.ended_at - c.started_at; s.doneCount++; }
  }
  const open = {};
  const evs = db.prepare('SELECT * FROM events WHERE store_id=? AND day=? ORDER BY ts').all(storeId, day);
  const closeBreak = (uid, ts) => {
    const o = open[uid]; if (!o) return;
    const ms = ts - o.ts; const s = get(uid);
    s.breakMs += ms; s[o.type === 'lunch' ? 'lunchMs' : 'smokeMs'] += ms; delete open[uid];
  };
  for (const e of evs) {
    if (e.type === 'day_closed') { for (const uid of Object.keys(open)) closeBreak(uid, e.ts); continue; }
    if (!e.user_id) continue;
    if (e.type === 'lunch' || e.type === 'smoke') { closeBreak(e.user_id, e.ts); open[e.user_id] = e; }
    else if (['back', 'end', 'admin_status'].includes(e.type)) {
      closeBreak(e.user_id, e.ts);
      if (e.type === 'admin_status' && /→ (обід|перекур)$/.test(e.text)) open[e.user_id] = { ts: e.ts, type: e.text.endsWith('обід') ? 'lunch' : 'smoke' };
    }
  }
  if (day === kyiv().day) for (const uid of Object.keys(open)) closeBreak(uid, Date.now());
  for (const s of Object.values(users)) {
    s.avgConsultMin = s.doneCount ? Math.round(s.consultMs / s.doneCount / 60000) : null;
    s.breakMin = Math.round(s.breakMs / 60000); s.lunchMin = Math.round(s.lunchMs / 60000); s.smokeMin = Math.round(s.smokeMs / 60000);
  }
  return users;
}

A.get('/overview', wrap(req => {
  const sid = req.user.store_id;
  const { changed } = Q.ensureDay(sid);
  if (changed) afterChange(sid);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.day || '') ? req.query.day : kyiv().day;
  const store = db.prepare('SELECT * FROM stores WHERE id=?').get(sid);
  const staff = db.prepare('SELECT * FROM users WHERE store_id=? ORDER BY active DESC, role, first_name').all(sid).map(u => ({
    id: u.id, name: displayName(u), first_name: u.first_name, last_name: u.last_name, role: u.role, title: u.title,
    active: !!u.active, login_code: u.login_code, zones: zonesOfUser.all(u.id).map(z => z.id), push_devices: subCount.get(u.id).n,
  }));
  const zones = db.prepare('SELECT id, name FROM zones WHERE store_id=? AND active=1 ORDER BY name').all(sid);
  const tasks = db.prepare(`SELECT t.*, z.name zone_name FROM tasks t LEFT JOIN zones z ON z.id=t.zone_id
    WHERE t.store_id=? AND t.status!='cancelled' AND (t.status IN ('open','taken') OR t.done_at > ?)
    ORDER BY (t.status='done'), t.urgent DESC, t.created_at DESC LIMIT 200`).all(sid, Date.now() - 7 * 24 * 3600e3).map(taskView);
  const events = db.prepare('SELECT ts, type, text, reason FROM events WHERE store_id=? AND day=? ORDER BY ts DESC LIMIT 500').all(sid, day);
  return {
    state: Q.publicState(sid), staff, zones, tasks, events, day, stats: dayStats(sid, day),
    settings: { name: store.name, close_time: store.close_time, lunch_limit: store.lunch_limit, smoke_limit: store.smoke_limit, refusal_window: store.refusal_window, strict_first: !!store.strict_first },
    links: links(store, baseUrl(req)),
  };
}));

A.post('/act', wrap(req => {
  const r = once(req, () => Q.adminAction(req.user, req.body));
  afterChange(req.user.store_id);
  return r;
}));

A.post('/settings', wrap(req => {
  const b = req.body, sid = req.user.store_id;
  const s = db.prepare('SELECT * FROM stores WHERE id=?').get(sid);
  const name = b.name !== undefined ? String(b.name).trim().slice(0, 60) || s.name : s.name;
  const ct = b.close_time !== undefined ? String(b.close_time) : s.close_time;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(ct)) throw new ApiError('Час закриття у форматі ГГ:ХХ');
  const int = (v, d, min, max) => v === undefined ? d : Math.max(min, Math.min(max, parseInt(v, 10) || 0));
  db.prepare('UPDATE stores SET name=?, close_time=?, lunch_limit=?, smoke_limit=?, refusal_window=?, strict_first=?, version=version+1 WHERE id=?').run(
    name, ct, int(b.lunch_limit, s.lunch_limit, 5, 240), int(b.smoke_limit, s.smoke_limit, 1, 120),
    int(b.refusal_window, s.refusal_window, 0, 60), b.strict_first === undefined ? s.strict_first : (b.strict_first ? 1 : 0), sid);
  const { day, hm } = kyiv();
  Q.log(sid, day, { actorId: req.user.id, type: 'settings', text: `${displayName(req.user)} змінює налаштування магазину (закриття о ${ct})` });
  // Якщо день закрився автоматично, а час закриття перенесли на пізніше — відкриваємо зміну знову
  const dr = db.prepare('SELECT * FROM days WHERE store_id=? AND day=?').get(sid, day);
  if (dr?.closed_at && dr.closed_by === 'auto' && hm < ct) Q.reopenDay(sid, day, req.user.id);
  afterChange(sid);
  return { ok: true };
}));

A.post('/zones', wrap(req => {
  const sid = req.user.store_id, b = req.body;
  if (b.op === 'add') {
    const name = String(b.name || '').trim().slice(0, 50);
    if (!name) throw new ApiError('Назва зони порожня');
    db.prepare('INSERT INTO zones(store_id,name) VALUES (?,?)').run(sid, name);
  } else if (b.op === 'rename' || b.op === 'delete') {
    const z = db.prepare('SELECT * FROM zones WHERE id=? AND store_id=?').get(Number(b.id), sid);
    if (!z) throw new ApiError('Зону не знайдено', 404);
    if (b.op === 'rename') db.prepare('UPDATE zones SET name=? WHERE id=?').run(String(b.name || '').trim().slice(0, 50) || z.name, z.id);
    else { db.prepare('UPDATE zones SET active=0 WHERE id=?').run(z.id); db.prepare('DELETE FROM user_zones WHERE zone_id=?').run(z.id); }
  } else throw new ApiError('Невідома дія');
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(sid); broadcast(sid);
  return { ok: true };
}));

A.post('/users/:id', wrap(req => {
  const sid = req.user.store_id, b = req.body;
  const u = db.prepare('SELECT * FROM users WHERE id=? AND store_id=?').get(Number(req.params.id), sid);
  if (!u) throw new ApiError('Працівника не знайдено', 404);
  if (b.role !== undefined) {
    if (!['seller', 'admin'].includes(b.role)) throw new ApiError('Невідома роль');
    if (u.id === req.user.id && b.role !== 'admin') throw new ApiError('Не можна зняти права адміністратора із себе');
    db.prepare('UPDATE users SET role=? WHERE id=?').run(b.role, u.id);
  }
  if (b.title !== undefined) db.prepare('UPDATE users SET title=? WHERE id=?').run(String(b.title).trim().slice(0, 40), u.id);
  if (b.first_name !== undefined && String(b.first_name).trim()) db.prepare('UPDATE users SET first_name=? WHERE id=?').run(String(b.first_name).trim().slice(0, 40), u.id);
  if (b.last_name !== undefined) db.prepare('UPDATE users SET last_name=? WHERE id=?').run(String(b.last_name).trim().slice(0, 40), u.id);
  if (Array.isArray(b.zones)) {
    db.prepare('DELETE FROM user_zones WHERE user_id=?').run(u.id);
    const ins = db.prepare('INSERT OR IGNORE INTO user_zones(user_id, zone_id) SELECT ?, id FROM zones WHERE id=? AND store_id=?');
    for (const z of b.zones) ins.run(u.id, Number(z), sid);
  }
  if (b.active !== undefined) {
    if (u.id === req.user.id) throw new ApiError('Не можна вимкнути власний доступ');
    db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, u.id);
    if (!b.active) {
      db.prepare('DELETE FROM push_subs WHERE user_id=?').run(u.id);
      const e = db.prepare("SELECT * FROM entries WHERE store_id=? AND day=? AND user_id=? AND status!='ended'").get(sid, kyiv().day, u.id);
      if (e) {
        db.prepare("UPDATE consults SET ended_at=?, result='admin' WHERE id=? AND ended_at IS NULL").run(Date.now(), e.consult_id);
        db.prepare("UPDATE entries SET status='ended', status_since=?, consult_id=NULL, prio=NULL WHERE id=?").run(Date.now(), e.id);
      }
      Q.log(sid, kyiv().day, { userId: u.id, actorId: req.user.id, type: 'access', text: `${displayName(req.user)} вимикає доступ: ${displayName(u)}` });
    }
  }
  if (b.reset_login) {
    db.prepare('UPDATE users SET token=?, login_code=? WHERE id=?').run(token(), code(8), u.id);
    db.prepare('DELETE FROM push_subs WHERE user_id=?').run(u.id);
  }
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(sid);
  afterChange(sid);
  return { ok: true };
}));

A.post('/codes', wrap(req => {
  const which = req.body.which;
  const col = { seller: 'seller_code', admin: 'admin_code', board: 'board_key' }[which];
  if (!col) throw new ApiError('Невідомий код');
  db.prepare(`UPDATE stores SET ${col}=? WHERE id=?`).run(which === 'board' ? code(16) : code(10), req.user.store_id);
  return { ok: true };
}));

A.post('/tasks', wrap(req => {
  const sid = req.user.store_id, b = req.body;
  const text = String(b.text || '').trim().slice(0, 500);
  if (!text) throw new ApiError('Опиши, що треба зробити');
  let zoneId = b.zone_id ? Number(b.zone_id) : null, assigneeId = b.assignee_id ? Number(b.assignee_id) : null;
  let zone = null, assignee = null;
  if (zoneId) { zone = db.prepare('SELECT * FROM zones WHERE id=? AND store_id=? AND active=1').get(zoneId, sid); if (!zone) throw new ApiError('Зону не знайдено'); }
  if (assigneeId) { assignee = db.prepare('SELECT * FROM users WHERE id=? AND store_id=? AND active=1').get(assigneeId, sid); if (!assignee) throw new ApiError('Працівника не знайдено'); }
  const r = db.prepare('INSERT INTO tasks(store_id,zone_id,assignee_id,text,urgent,created_by,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(sid, zoneId, assigneeId, text, b.urgent ? 1 : 0, req.user.id, Date.now());
  const day = kyiv().day;
  const target = assignee ? displayName(assignee) : zone ? `зона «${zone.name}»` : 'усі';
  Q.log(sid, day, { actorId: req.user.id, type: 'task_new', text: `${displayName(req.user)} — нове завдання (${target}): «${text.slice(0, 60)}»` });

  // кому надіслати push
  const onShift = new Set(db.prepare("SELECT user_id FROM entries WHERE store_id=? AND day=? AND status!='ended'").all(sid, day).map(x => x.user_id));
  let recipients;
  if (assignee) recipients = [assignee.id];
  else {
    const pool = zone
      ? db.prepare('SELECT u.id FROM user_zones uz JOIN users u ON u.id=uz.user_id WHERE uz.zone_id=? AND u.active=1').all(zone.id).map(x => x.id)
      : db.prepare("SELECT id FROM users WHERE store_id=? AND active=1 AND role='seller'").all(sid).map(x => x.id);
    recipients = pool.filter(id => onShift.has(id));
    if (!recipients.length && zone) recipients = pool; // нікого з зони на зміні — повідомити всіх із зони
  }
  const title = (b.urgent ? '🔴 Терміново: ' : '📋 ') + (zone ? `Зона «${zone.name}»` : 'Нове завдання');
  for (const id of recipients) if (id !== req.user.id) push.sendToUser(id, { title, body: text.slice(0, 140), tag: 'task-' + r.lastInsertRowid, url: '/?tab=tasks' }).catch(() => {});
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(sid); broadcast(sid);
  return { ok: true, notified: recipients.length };
}));

A.post('/tasks/:id/cancel', wrap(req => {
  const sid = req.user.store_id;
  const t = db.prepare('SELECT * FROM tasks WHERE id=? AND store_id=?').get(Number(req.params.id), sid);
  if (!t) throw new ApiError('Завдання не знайдено', 404);
  db.prepare("UPDATE tasks SET status='cancelled' WHERE id=?").run(t.id);
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(sid); broadcast(sid);
  return { ok: true };
}));
A.post('/tasks/:id/reopen', wrap(req => {
  const sid = req.user.store_id;
  const t = db.prepare('SELECT * FROM tasks WHERE id=? AND store_id=?').get(Number(req.params.id), sid);
  if (!t) throw new ApiError('Завдання не знайдено', 404);
  db.prepare("UPDATE tasks SET status='open', taken_by=NULL, taken_at=NULL, done_by=NULL, done_at=NULL, done_note=NULL WHERE id=?").run(t.id);
  push.sendToUser(t.done_by || t.taken_by || 0, { title: '↩️ Завдання повернуто', body: t.text.slice(0, 140), tag: 'task-' + t.id, url: '/?tab=tasks' }).catch(() => {});
  db.prepare('UPDATE stores SET version=version+1 WHERE id=?').run(sid); broadcast(sid);
  return { ok: true };
}));

const QRCode = require('qrcode');
A.get('/qr', async (req, res) => {
  const svg = await QRCode.toString(String(req.query.text || '').slice(0, 300), { type: 'svg', margin: 1, color: { dark: '#182218', light: '#ffffff' } });
  res.type('image/svg+xml').send(svg);
});

app.use('/api/admin', A);

// ---------- екран для планшета (тільки перегляд) ----------
const storeByBoard = db.prepare('SELECT * FROM stores WHERE board_key=?');
function boardStore(req) {
  const s = storeByBoard.get(String(req.params.key));
  if (!s) throw new ApiError('Посилання недійсне', 404);
  return s;
}
app.get('/api/board/:key/state', wrap(req => {
  const s = boardStore(req);
  const { changed } = Q.ensureDay(s.id); if (changed) afterChange(s.id);
  return Q.publicState(s.id);
}));
app.get('/api/board/:key/stream', (req, res) => {
  const s = storeByBoard.get(String(req.params.key));
  if (!s) return res.status(404).end();
  openStream(req, res, s.id);
});

// ---------- сторінки ----------
function baseUrl(req) {
  return ((process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL) || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}
app.get('/manifest.webmanifest', (req, res) => {
  // Для iPhone: застосунок на головному екрані має окреме сховище cookie,
  // тому start_url містить персональний код входу — вхід відбудеться автоматично.
  const u = currentUser(req);
  res.type('application/manifest+json').set('Cache-Control', 'no-store').send(JSON.stringify({
    name: 'COMFY Черга', short_name: 'Черга', lang: 'uk', display: 'standalone', orientation: 'portrait',
    start_url: u ? `/?login=${u.login_code}` : '/', scope: '/', background_color: '#F5F7F4', theme_color: '#43B02A',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }));
});
app.get('/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUB, 'sw.js')));
app.use(express.static(PUB, { index: false, maxAge: '1h' }));
app.get('/board/:key', (req, res) => res.sendFile(path.join(PUB, 'board.html')));
app.get(['/', '/join/:code', '/login', '/admin'], (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUB, 'index.html')));
app.get('/health', (req, res) => res.json({ ok: true }));

// ---------- розклад: закриття дня та прибирання ----------
setInterval(() => {
  for (const s of db.prepare('SELECT id FROM stores').all()) {
    try { const { changed } = Q.ensureDay(s.id); if (changed) afterChange(s.id); } catch (e) { console.error(e); }
  }
  db.prepare('DELETE FROM requests WHERE ts < ?').run(Date.now() - 2 * 24 * 3600e3);
}, 20000);

ensureFirstStore((process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL) || `http://localhost:${PORT}`);
app.listen(PORT, () => console.log(`COMFY Черга працює на порту ${PORT}`));
