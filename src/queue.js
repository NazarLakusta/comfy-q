// Уся логіка черги. Кожна дія — одна транзакція SQLite:
// позиція + статус + запис в історію змінюються разом або не змінюються взагалі.
// better-sqlite3 синхронний, тож одночасні натискання виконуються строго по черзі.
const { db } = require('./db');
const { kyiv, ApiError, displayName } = require('./util');

const IN_QUEUE = ['ready', 'client'];
const now = () => Date.now();

// ---------- допоміжне ----------
const q = {
  store: db.prepare('SELECT * FROM stores WHERE id=?'),
  dayRow: db.prepare('SELECT * FROM days WHERE store_id=? AND day=?'),
  entry: db.prepare('SELECT * FROM entries WHERE store_id=? AND day=? AND user_id=?'),
  ordered: db.prepare(`SELECT e.*, u.first_name, u.last_name, u.title FROM entries e JOIN users u ON u.id=e.user_id
    WHERE e.store_id=? AND e.day=? ORDER BY (e.prio IS NULL), e.prio, e.seq`),
  maxSeq: db.prepare('SELECT COALESCE(MAX(seq),0) m FROM entries WHERE store_id=? AND day=?'),
  maxPrio: db.prepare('SELECT COALESCE(MAX(prio),0) m FROM entries WHERE store_id=? AND day=?'),
  user: db.prepare('SELECT * FROM users WHERE id=?'),
  consult: db.prepare('SELECT * FROM consults WHERE id=?'),
  bump: db.prepare('UPDATE stores SET version=version+1 WHERE id=?'),
  log: db.prepare(`INSERT INTO events(store_id,day,ts,user_id,actor_id,type,text,reason) VALUES (?,?,?,?,?,?,?,?)`),
  setStatus: db.prepare('UPDATE entries SET status=?, status_since=? WHERE id=?'),
};

function log(storeId, day, { userId = null, actorId = null, type, text, reason = null }) {
  q.log.run(storeId, day, now(), userId, actorId, type, text, reason);
}
const nextSeq = (s, d) => q.maxSeq.get(s, d).m + 1;
const isClosed = (s, d) => !!q.dayRow.get(s, d)?.closed_at;

function orderedEntries(storeId, day) {
  return q.ordered.all(storeId, day);
}
function readyList(storeId, day) {
  return orderedEntries(storeId, day).filter(e => e.status === 'ready');
}

// ---------- закриття дня ----------
const closeDay = db.transaction((storeId, day, by = 'auto', actorId = null) => {
  if (isClosed(storeId, day)) return false;
  const t = now();
  db.prepare(`UPDATE consults SET ended_at=?, result='day_closed' WHERE store_id=? AND day=? AND ended_at IS NULL`).run(t, storeId, day);
  db.prepare(`UPDATE entries SET status='ended', status_since=?, consult_id=NULL, prio=NULL, notify_state='' WHERE store_id=? AND day=? AND status!='ended'`).run(t, storeId, day);
  db.prepare(`INSERT INTO days(store_id,day,closed_at,closed_by) VALUES (?,?,?,?)
    ON CONFLICT(store_id,day) DO UPDATE SET closed_at=excluded.closed_at, closed_by=excluded.closed_by`).run(storeId, day, t, by);
  log(storeId, day, { actorId, type: 'day_closed', text: by === 'auto' ? 'Зміну закрито автоматично' : 'Зміну закрито адміністратором' });
  q.bump.run(storeId);
  return true;
});

function reopenDay(storeId, day, actorId) {
  db.prepare('DELETE FROM days WHERE store_id=? AND day=?').run(storeId, day);
  log(storeId, day, { actorId, type: 'day_open', text: 'Зміну відкрито знову — усі приєднуються до черги заново' });
  q.bump.run(storeId);
}

/** Перевіряє дату/час і за потреби закриває день. Викликається перед кожною дією та за розкладом. */
function ensureDay(storeId) {
  const store = q.store.get(storeId);
  const { day, hm } = kyiv();
  let changed = false;
  const stale = db.prepare(`SELECT DISTINCT day FROM entries WHERE store_id=? AND day<? AND status!='ended'`).all(storeId, day);
  for (const s of stale) changed = closeDay(storeId, s.day, 'auto') || changed;
  if (hm >= store.close_time && !isClosed(storeId, day)) changed = closeDay(storeId, day, 'auto') || changed;
  return { day, closed: isClosed(storeId, day), changed };
}

// ---------- дії ----------
function startConsult(e, store, day, actor, reason) {
  const t = now();
  const c = db.prepare('INSERT INTO consults(store_id,day,user_id,started_at) VALUES (?,?,?,?)').run(store.id, day, e.user_id, t);
  db.prepare(`UPDATE entries SET status='client', status_since=?, consult_id=?, prio=NULL, seq=? WHERE id=?`)
    .run(t, c.lastInsertRowid, nextSeq(store.id, day), e.id);
  const u = q.user.get(e.user_id);
  if (actor && actor.id !== e.user_id) {
    log(store.id, day, { userId: e.user_id, actorId: actor.id, type: 'admin_take', text: `${displayName(u)} — клієнт поза чергою (оформив ${displayName(actor)})`, reason });
  } else {
    log(store.id, day, { userId: e.user_id, actorId: e.user_id, type: 'take', text: `${displayName(u)} — з клієнтом` });
  }
}

function endConsult(e, store, day, result) {
  if (!e.consult_id) return;
  db.prepare('UPDATE consults SET ended_at=?, result=? WHERE id=? AND ended_at IS NULL').run(now(), result, e.consult_id);
  db.prepare('UPDATE entries SET consult_id=NULL WHERE id=?').run(e.id);
}

const BREAKS = { lunch: 'на обіді', smoke: 'на перекурі' };

/** Дії продавця над власним статусом. */
function sellerAction(user, action, clientDay) {
  const store = q.store.get(user.store_id);
  return db.transaction(() => {
    const { day, closed } = ensureDay(store.id);
    if (clientDay && clientDay !== day) throw new ApiError('Екран застарів — почався новий день. Оновлюю…', 409);
    if (closed) throw new ApiError('Зміну на сьогодні вже закрито. Нова черга — завтра.', 409);
    const name = displayName(user);
    let e = q.entry.get(store.id, day, user.id);
    const t = now();

    switch (action) {
      case 'join': {
        if (e && e.status !== 'ended') return { ok: true, note: 'Ти вже в черзі' };
        if (e) {
          db.prepare(`UPDATE entries SET status='ready', status_since=?, seq=?, prio=NULL, notify_state='' WHERE id=?`).run(t, nextSeq(store.id, day), e.id);
        } else {
          db.prepare(`INSERT INTO entries(store_id,day,user_id,seq,status,status_since,joined_at) VALUES (?,?,?,?, 'ready', ?, ?)`)
            .run(store.id, day, user.id, nextSeq(store.id, day), t, t);
        }
        log(store.id, day, { userId: user.id, actorId: user.id, type: 'join', text: `${name} — приєднання до черги` });
        break;
      }
      case 'take': {
        if (!e || e.status === 'ended') throw new ApiError('Ти зараз не в черзі');
        if (e.status === 'client') return { ok: true, note: 'Ти вже з клієнтом' };
        if (e.status !== 'ready') throw new ApiError('Спочатку повернись у чергу');
        const first = readyList(store.id, day)[0];
        if (store.strict_first && first && first.user_id !== user.id) {
          throw new ApiError(`Черга вже змінилася — зараз першим є ${displayName(first)}`, 409);
        }
        startConsult(e, store, day, user);
        break;
      }
      case 'finish': {
        if (!e || e.status !== 'client') return { ok: true, note: 'Консультацію вже завершено' };
        endConsult(e, store, day, 'done');
        q.setStatus.run('ready', t, e.id);
        log(store.id, day, { userId: user.id, actorId: user.id, type: 'finish', text: `${name} — консультацію завершено, готовність` });
        break;
      }
      case 'refuse': {
        if (!e || e.status !== 'client' || !e.consult_id) throw new ApiError('Немає відкритої консультації — повернення через відмову недоступне');
        const c = q.consult.get(e.consult_id);
        const limit = store.refusal_window * 60000;
        if (store.refusal_window > 0 && t - c.started_at > limit) {
          throw new ApiError(`Відмову можна оформити протягом ${store.refusal_window} хв від початку. Натисни «Завершив консультацію».`);
        }
        endConsult(e, store, day, 'refused');
        db.prepare(`UPDATE entries SET status='ready', status_since=?, prio=? WHERE id=?`).run(t, q.maxPrio.get(store.id, day).m + 1, e.id);
        log(store.id, day, { userId: user.id, actorId: user.id, type: 'refuse', text: `${name} — відмова клієнта, повернення першим` });
        break;
      }
      case 'lunch':
      case 'smoke': {
        if (!e || e.status === 'ended') throw new ApiError('Ти зараз не на зміні');
        if (e.status === 'client') throw new ApiError('Спочатку заверши консультацію');
        if (e.status === action) return { ok: true };
        if (e.status !== 'ready') throw new ApiError('Ти вже на перерві');
        db.prepare(`UPDATE entries SET status=?, status_since=?, prio=NULL WHERE id=?`).run(action, t, e.id);
        log(store.id, day, { userId: user.id, actorId: user.id, type: action, text: `${name} — ${action === 'lunch' ? 'обід' : 'перекур'}` });
        break;
      }
      case 'back': {
        if (!e || !BREAKS[e.status]) return { ok: true, note: 'Ти вже в черзі' };
        const mins = Math.round((t - e.status_since) / 60000);
        db.prepare(`UPDATE entries SET status='ready', status_since=?, seq=?, prio=NULL WHERE id=?`).run(t, nextSeq(store.id, day), e.id);
        log(store.id, day, { userId: user.id, actorId: user.id, type: 'back', text: `${name} — повернення в кінець черги (перерва ${mins} хв)` });
        break;
      }
      case 'end': {
        if (!e || e.status === 'ended') return { ok: true };
        if (e.status === 'client') throw new ApiError('Спочатку заверши консультацію');
        db.prepare(`UPDATE entries SET status='ended', status_since=?, prio=NULL WHERE id=?`).run(t, e.id);
        log(store.id, day, { userId: user.id, actorId: user.id, type: 'end', text: `${name} — кінець зміни` });
        break;
      }
      default: throw new ApiError('Невідома дія');
    }
    q.bump.run(store.id);
    return { ok: true, day };
  })();
}

/** Адміністративні виправлення (з причиною, видимі в історії). */
function adminAction(admin, { action, user_id, status, dir, reason }) {
  const store = q.store.get(admin.store_id);
  reason = (reason || '').trim();
  return db.transaction(() => {
    const { day, closed } = ensureDay(store.id);
    if (action === 'close_day') {
      closeDay(store.id, day, 'admin', admin.id);
      return { ok: true };
    }
    if (action === 'reopen_day') {
      if (!closed) return { ok: true };
      if (kyiv().hm >= store.close_time) throw new ApiError(`Час закриття (${store.close_time}) уже минув. Зміни його в налаштуваннях.`);
      reopenDay(store.id, day, admin.id);
      return { ok: true };
    }
    if (closed) throw new ApiError('Зміну на сьогодні закрито');
    const target = q.user.get(Number(user_id));
    if (!target || target.store_id !== store.id) throw new ApiError('Працівника не знайдено', 404);
    if (!reason) throw new ApiError('Вкажи причину — вона буде в історії');
    const tName = displayName(target), aName = displayName(admin);
    let e = q.entry.get(store.id, day, target.id);
    const t = now();

    if (action === 'status') {
      if (e?.status === 'client' && status !== 'client') endConsult(e, store, day, 'admin');
      if (status === 'ready') {
        if (!e) {
          db.prepare(`INSERT INTO entries(store_id,day,user_id,seq,status,status_since,joined_at) VALUES (?,?,?,?, 'ready', ?, ?)`)
            .run(store.id, day, target.id, nextSeq(store.id, day), t, t);
        } else if (e.status === 'client') {
          q.setStatus.run('ready', t, e.id); // лишається на своєму місці
        } else if (e.status !== 'ready') {
          db.prepare(`UPDATE entries SET status='ready', status_since=?, seq=?, prio=NULL WHERE id=?`).run(t, nextSeq(store.id, day), e.id);
        }
      } else if (['lunch', 'smoke', 'ended'].includes(status)) {
        if (!e) throw new ApiError('Працівник сьогодні не на зміні');
        db.prepare(`UPDATE entries SET status=?, status_since=?, prio=NULL WHERE id=?`).run(status, t, e.id);
      } else throw new ApiError('Невідомий статус');
      const label = { ready: 'готовий у черзі', lunch: 'обід', smoke: 'перекур', ended: 'кінець зміни' }[status];
      log(store.id, day, { userId: target.id, actorId: admin.id, type: 'admin_status', text: `${aName} змінює статус: ${tName} → ${label}`, reason });
    } else if (action === 'move') {
      const list = orderedEntries(store.id, day).filter(x => IN_QUEUE.includes(x.status));
      const i = list.findIndex(x => x.user_id === target.id);
      if (i < 0) throw new ApiError('Працівник не в черзі');
      const j = { top: 0, up: Math.max(0, i - 1), down: Math.min(list.length - 1, i + 1), bottom: list.length - 1 }[dir];
      if (j === undefined) throw new ApiError('Невідомий напрям');
      const [item] = list.splice(i, 1);
      list.splice(j, 0, item);
      const upd = db.prepare('UPDATE entries SET seq=?, prio=NULL WHERE id=?');
      list.forEach((x, k) => upd.run(k + 1, x.id));
      // ті, хто поза чергою (перерва), мають бути «позаду», коли повернуться — nextSeq це гарантує
      log(store.id, day, { userId: target.id, actorId: admin.id, type: 'admin_move', text: `${aName} змінює порядок: ${tName} → місце ${j + 1}`, reason });
    } else if (action === 'take') {
      if (!e || e.status !== 'ready') throw new ApiError('Працівник має бути готовим у черзі');
      startConsult(e, store, day, admin, reason);
    } else throw new ApiError('Невідома дія');

    q.bump.run(store.id);
    return { ok: true };
  })();
}

// ---------- стан для екранів ----------
function publicState(storeId) {
  const store = q.store.get(storeId);
  const { day } = kyiv();
  const closed = isClosed(storeId, day);
  const all = orderedEntries(storeId, day);
  let readyPos = 0;
  const consultStarts = {};
  for (const c of db.prepare('SELECT id, started_at FROM consults WHERE store_id=? AND day=? AND ended_at IS NULL').all(storeId, day)) consultStarts[c.id] = c.started_at;
  const map = e => ({
    user_id: e.user_id, name: displayName(e), title: e.title, status: e.status, since: e.status_since,
    priority: e.prio != null, consult_started: e.consult_id ? consultStarts[e.consult_id] : null,
  });
  const queue = all.filter(e => IN_QUEUE.includes(e.status)).map(e => {
    const m = map(e);
    if (e.status === 'ready') m.pos = ++readyPos;
    return m;
  });
  const breaks = all.filter(e => BREAKS[e.status]).sort((a, b) => a.status_since - b.status_since).map(map);
  const ended = all.filter(e => e.status === 'ended').map(map);
  return {
    store: { id: store.id, name: store.name, close_time: store.close_time, lunch_limit: store.lunch_limit, smoke_limit: store.smoke_limit, refusal_window: store.refusal_window, strict_first: !!store.strict_first },
    day, closed, version: store.version, serverTime: now(),
    queue, breaks, ended,
    readyCount: readyPos,
    onShift: queue.length + breaks.length,
  };
}

/** Які push треба надіслати після зміни черги. Повертає [{user_id, kind, aheadName}] */
const computeNotifications = db.transaction(storeId => {
  const { day } = kyiv();
  const all = orderedEntries(storeId, day);
  const ready = all.filter(e => e.status === 'ready');
  const out = [];
  const upd = db.prepare('UPDATE entries SET notify_state=? WHERE id=?');
  for (const e of all) {
    const idx = ready.findIndex(r => r.id === e.id);
    const ns = idx === 0 ? 'first' : idx === 1 ? 'next' : '';
    if (ns === e.notify_state) continue;
    if (ns === 'first') out.push({ user_id: e.user_id, kind: 'first' });
    if (ns === 'next' && e.notify_state === '') out.push({ user_id: e.user_id, kind: 'next', aheadName: displayName(ready[0]) });
    upd.run(ns, e.id);
  }
  return out;
});

module.exports = { ensureDay, closeDay, reopenDay,sellerAction, adminAction, publicState, computeNotifications, orderedEntries, log, isClosed, BREAKS };
