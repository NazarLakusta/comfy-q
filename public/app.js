/* COMFY Черга — інтерфейс продавця */
'use strict';

// ---------------- утиліти ----------------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  client: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  lunch: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
  smoke: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>',
  ended: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  queue: '<path d="M4 6h16M4 12h11M4 18h7"/>',
  tasks: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  admin: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  go: '<circle cx="12" cy="12" r="10"/><path d="m12 16 4-4-4-4M8 12h8"/>',
  more: '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  top: '<path d="M17 11 12 6l-5 5M17 18l-5-5-5 5"/>', bottom: '<path d="m7 6 5 5 5-5M7 13l5 5 5-5"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>', wifi: '<path d="M12 20h.01M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 14 0M2 8.8a15 15 0 0 1 20 0"/><path d="m2 2 20 20"/>',
  play: '<path d="M5 12h14M13 6l6 6-6 6"/>', home: '<path d="M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tablet: '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M12 18h.01"/>', pin: '<path d="M12 22s7-7.4 7-12a7 7 0 1 0-14 0c0 4.6 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
};
const icon = (n, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n] || ''}</svg>`;

const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
};
// Орудний відмінок для «Стоїш за Михайлом»
const INSTR_EXC = { 'Ігор': 'Ігорем', 'Лев': 'Левом', 'Петро': 'Петром', 'Олег': 'Олегом' };
function instr(full) {
  const [w, ...rest] = String(full).split(' ');
  let r = w;
  if (INSTR_EXC[w]) r = INSTR_EXC[w];
  else if (!/[а-яіїєґ]$/i.test(w)) r = w;
  else if (/ія$/i.test(w)) r = w.slice(0, -1) + 'єю';
  else if (/[жчшщ]а$/i.test(w)) r = w.slice(0, -1) + 'ею';
  else if (/а$/i.test(w)) r = w.slice(0, -1) + 'ою';
  else if (/я$/i.test(w)) r = w.slice(0, -1) + 'ею';
  else if (/о$/i.test(w)) r = w.slice(0, -1) + 'ом';
  else if (/[ий]$/i.test(w)) r = w.slice(0, -1) + 'єм';
  else if (/ь$/i.test(w)) r = w.slice(0, -1) + 'ем';
  else if (/[жчшщ]$/i.test(w)) r = w + 'ем';
  else r = w + 'ом';
  return [r, ...rest].join(' ');
}

let clockSkew = 0; // різниця між годинником сервера і телефона
const now = () => Date.now() + clockSkew;
const minsSince = ts => Math.max(0, Math.floor((now() - ts) / 60000));
const mmss = ms => { ms = Math.max(0, ms); const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const hm = ts => new Date(ts).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const dayLabel = d => new Date(d + 'T12:00:00').toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2));
const STATUS = {
  ready: { t: 'Готовий', i: 'check' }, client: { t: 'З клієнтом', i: 'client' },
  lunch: { t: 'Обід', i: 'lunch' }, smoke: { t: 'Перекур', i: 'smoke' }, ended: { t: 'Зміну завершено', i: 'ended' },
};
const tag = (st, extra = '') => `<span class="tag ${st}">${icon(STATUS[st].i)}${STATUS[st].t}${extra}</span>`;

class HttpError extends Error { constructor(m, s) { super(m); this.status = s; } }
async function api(path, body, method) {
  let r;
  try {
    r = await fetch(path, { method: method || (body ? 'POST' : 'GET'), headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin', cache: 'no-store' });
  } catch { throw new HttpError('Немає з’єднання з сервером', 0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(j.error || 'Помилка ' + r.status, r.status);
  return j;
}

let toastTimer;
function toast(msg, err) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), err ? 4500 : 2500);
}

/** Модальне вікно знизу. buttons: [{text, cls, onClick(close, sheetEl) | value}] */
function sheet(html, buttons = []) {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'sheet-back';
    back.innerHTML = `<div class="sheet" role="dialog"><div class="grab"></div>${html}<div class="menu-list" style="margin-top:16px">${buttons.map((b, i) => `<button class="btn block ${b.cls || ''}" data-i="${i}">${b.text}</button>`).join('')}</div></div>`;
    const close = v => { back.remove(); resolve(v); };
    back.addEventListener('click', async e => {
      if (e.target === back) return close(null);
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const cfg = buttons[+b.dataset.i];
      if (cfg.onClick) { b.classList.add('busy'); try { await cfg.onClick(close, back); } finally { b.classList.remove('busy'); } }
      else close(cfg.value ?? null);
    });
    document.body.appendChild(back);
    const f = back.querySelector('input,textarea'); if (f && !('ontouchstart' in window)) f.focus();
  });
}

// ---------------- стан ----------------
let S = null;            // останній стан із сервера
let tab = 'queue';
let online = false;
let es = null;
let lastFirst = false;
let profileDirty = true;
const CACHE_KEY = 'cq_last_state';
const REG_KEY = 'cq_reg';

// Якщо сервер перезапустився з чистою базою (безкоштовний хостинг) — тихо реєструємось знову з тим самим іменем
async function autoReregister() {
  let r; try { r = JSON.parse(localStorage.getItem(REG_KEY) || 'null'); } catch {}
  if (!r?.code || !r.first_name) return false;
  try { await api('/api/register', r); return true; } catch { return false; }
}
// «Пульс»: поки Черга відкрита, сервер не засинає
setInterval(() => { if (document.visibilityState === 'visible') fetch('/health', { cache: 'no-store' }).catch(() => {}); }, 4 * 60000);

async function loadState() {
  try {
    const d = await api('/api/state');
    clockSkew = d.serverTime - Date.now();
    const becameFirst = d.me_entry?.status === 'ready' && d.me_entry.pos === 1 && !lastFirst && S;
    lastFirst = d.me_entry?.status === 'ready' && d.me_entry.pos === 1;
    if (S && S.me?.zones?.length !== d.me?.zones?.length) profileDirty = true;
    S = d;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(d));
      if (d.me.invite) localStorage.setItem(REG_KEY, JSON.stringify({ code: d.me.invite, first_name: d.me.first_name, last_name: d.me.last_name }));
    } catch {}
    setOnline(true);
    render();
    if (becameFirst) { navigator.vibrate?.([180, 80, 180]); document.querySelector('.hero')?.classList.add('pulse'); }
    return d;
  } catch (e) {
    if (e.status === 401) {
      if (S && !loadState._re) { loadState._re = true; const ok = await autoReregister(); loadState._re = false; if (ok) return loadState(); }
      if (S) location.reload();
      throw e;
    }
    setOnline(false);
    throw e;
  }
}

function setOnline(v) {
  if (online === v) return;
  online = v;
  const sync = $('#sync');
  sync.className = 'sync' + (v ? '' : ' off');
  sync.textContent = v ? 'Синхронізовано' : 'Офлайн';
  const off = $('#offline');
  off.classList.toggle('hidden', v);
  off.innerHTML = `${icon('wifi')}<span>Немає з’єднання. Показано останній отриманий стан.</span>`;
  document.querySelectorAll('[data-online]').forEach(b => b.disabled = !v);
}

let reconnectTimer;
function connectStream() {
  if (es) es.close();
  es = new EventSource('/api/stream');
  es.addEventListener('v', e => { if (!S || +e.data !== S.version) loadState().catch(() => {}); else setOnline(true); });
  es.onopen = () => { loadState().catch(() => {}); };
  es.onerror = () => {
    setOnline(false);
    if (es.readyState === 2) { clearTimeout(reconnectTimer); reconnectTimer = setTimeout(connectStream, 3000); }
  };
}

// ---------------- дії ----------------
async function act(action, btn, extra = {}) {
  if (!online) return toast('Немає з’єднання — дію не виконано', true);
  btn?.classList.add('busy');
  document.querySelectorAll('[data-online]').forEach(b => b.disabled = true);
  try {
    const r = await api('/api/act', { action, rid: rid(), day: S?.day, ...extra });
    if (r.note) toast(r.note);
  } catch (e) {
    toast(e.message, true);
  } finally {
    btn?.classList.remove('busy');
    await loadState().catch(() => {});
  }
}

async function confirmRefuse(btn) {
  const ok = await sheet(`<h3>Клієнт одразу відмовився від допомоги?</h3><p>Тебе буде повернуто на перше місце в черзі.</p>`,
    [{ text: `${icon('undo')} Так, повернути`, cls: 'go', value: true }, { text: 'Скасувати', cls: 'ghost', value: false }]);
  if (ok) act('refuse', btn);
}
async function confirmEnd(btn) {
  const ok = await sheet(`<h3>Завершити зміну?</h3><p>Ти вийдеш із черги до кінця дня. Якщо натиснув помилково — повернешся кнопкою «Повернутися на зміну» (у кінець черги).</p>`,
    [{ text: 'Завершити зміну', cls: 'danger-solid', value: true }, { text: 'Скасувати', cls: 'ghost', value: false }]);
  if (ok) act('end', btn);
}

// ---------------- рендер ----------------
function render() {
  if (!S) return;
  $('#storeLine').textContent = `${S.store.name} · ${dayLabel(S.day)}`;
  $('#appEl').classList.toggle('wide', tab === 'admin');
  renderTabbar();
  if (tab === 'queue') renderQueue();
  else if (tab === 'tasks') renderTasks();
  else if (tab === 'profile') { if (profileDirty) renderProfile(); else updateProfileLive(); }
  else if (tab === 'admin') window.Admin?.refresh();
  if (tab !== 'queue') $('#actionbar').innerHTML = '';
  fitDock();
  tick();
}

function fitDock() {
  const d = document.querySelector('.dock');
  if (d) $('#appEl').style.paddingBottom = (d.offsetHeight + 24) + 'px';
}
window.addEventListener('resize', fitDock);

function renderTabbar() {
  const open = S.tasks.filter(t => t.status !== 'done').length;
  const tabs = [['queue', 'Черга', 'queue'], ['tasks', 'Завдання', 'tasks', open], ['profile', 'Профіль', 'user']];
  if (S.me.role === 'admin') tabs.push(['admin', 'Керування', 'admin']);
  $('#tabbar').innerHTML = tabs.map(([k, t, i, b]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${icon(i, 'lg')}<span>${t}</span>${b ? `<span class="badge">${b}</span>` : ''}</button>`).join('');
}

function setTab(t) {
  if (t === tab) return;
  tab = t; profileDirty = true;
  window.scrollTo({ top: 0 });
  history.replaceState(null, '', t === 'admin' ? '/admin' : t === 'queue' ? '/' : '/?tab=' + t);
  if (t === 'admin') window.Admin?.mount($('#view'));
  render();
}

function heroHtml() {
  const me = S.me_entry, first = esc(S.me.first_name);
  if (S.closed) return `<div class="card hero closed"><div class="eyebrow">Сьогодні</div><div class="big">Зміну закрито</div><div class="line">Нова черга почнеться завтра. Гарного відпочинку!</div></div>`;
  if (!me) return `<div class="card hero"><div class="eyebrow">Привіт, ${first}!</div><div class="big">Готовий почати зміну?</div>
      <div class="line">Зараз на зміні: <b>${S.onShift}</b> ${plural(S.onShift, 'продавець', 'продавці', 'продавців')}</div></div>`;
  if (me.status === 'ended') return `<div class="card hero ended"><div class="eyebrow">${first}</div><div class="big">Зміну завершено</div><div class="line">Гарного вечора! Якщо ще працюєш — повернись на зміну.</div></div>`;
  if (me.status === 'ready' && me.pos === 1) return `<div class="card hero first"><div class="eyebrow">Ти перший</div><div class="big">Твоя черга!</div>
      <div class="line">Наступного клієнта зустрічаєш ти</div>${me.priority ? '<div class="pill" style="color:var(--green-dark)">' + icon('zap') + 'Пріоритет після відмови</div>' : ''}</div>`;
  if (me.status === 'ready') {
    return `<div class="card hero"><div class="eyebrow">Ти в черзі</div><div class="big">Ти <span class="num">№${me.pos}</span> у черзі</div>
      <div class="line">Стоїш за <b>${esc(instr(me.behind))}</b></div>
      <div class="line">Перед тобою — <b>${me.ahead}</b> ${plural(me.ahead, 'продавець', 'продавці', 'продавців')}</div>
      ${me.priority ? '<div class="pill">' + icon('zap') + 'Пріоритет після відмови</div>' : ''}
      <div class="hero-stats"><div><b>${S.readyCount}</b><span>готових у черзі</span></div><div><b>${S.onShift}</b><span>усього на зміні</span></div></div></div>`;
  }
  if (me.status === 'client') return `<div class="card hero client"><div class="eyebrow">${icon('client')} Ти з клієнтом</div>
      <div class="big" data-timer="${me.consult_started}">00:00</div>
      <div class="line">Після консультації натисни «Завершив консультацію» — залишишся на своєму місці в черзі.</div></div>`;
  const lunch = me.status === 'lunch', limit = lunch ? S.store.lunch_limit : S.store.smoke_limit;
  return `<div class="card hero break" data-limit="${limit}" data-since="${me.since}"><div class="eyebrow">${icon(me.status)} ${lunch ? 'Ти на обіді' : 'Ти на перекурі'}</div>
      <div class="big">Минуло: <span data-mins="${me.since}">0</span> хв</div>
      <div class="line">Повернення завжди вручну — ти станеш у кінець черги.</div>
      <div class="pill" data-limitpill>Ліміт ${limit} хв</div></div>`;
}

function actionbarHtml() {
  const me = S.me_entry;
  const on = 'data-online' + (online ? '' : ' disabled');
  if (S.closed) return '';
  if (!me) return `<button class="btn go xl block" data-act="join" ${on}>${icon('play')} Приєднатися до черги</button>`;
  if (me.status === 'ended') return `<button class="btn soft xl block" data-act="join" ${on}>Повернутися на зміну</button>`;
  const breaks = `<div class="row"><button class="btn warn" data-act="lunch" ${on}>${icon('lunch')} На обід</button><button class="btn warn" data-act="smoke" ${on}>${icon('smoke')} На перекур</button></div>`;
  const end = `<button class="btn ghost block" data-act="end" ${on}>${icon('ended')} Завершити зміну</button>`;
  if (me.status === 'ready' && me.pos === 1) return `<button class="btn go xl block" data-act="take" ${on}>${icon('go')} Підійшов до клієнта</button>${breaks}${end}`;
  if (me.status === 'ready') return `${breaks}${end}`;
  if (me.status === 'client') {
    const canRefuse = !me.refuse_until || me.refuse_until > now();
    return `<button class="btn primary xl block" data-act="finish" ${on}>${icon('check')} Завершив консультацію</button>
      ${canRefuse ? `<button class="btn warn block" data-act="refuse" ${on} data-until="${me.refuse_until || ''}">${icon('undo')}<span style="text-align:left">Клієнт відмовився — повернутися першим<span data-left style="display:block;font-size:13px;font-weight:600;opacity:.75"></span></span></button>` : ''}`;
  }
  return `<button class="btn go xl block" data-act="back" ${on}>${icon('play')} Повернувся — стати в чергу</button>${end}`;
}

function personRow(p, opts = {}) {
  const me = p.user_id === S.me.id;
  let right = '';
  if (p.status === 'client') right = `<span class="tag client">${icon('client')}<span data-mins="${p.consult_started || p.since}">0</span> хв</span>`;
  else if (p.status === 'lunch' || p.status === 'smoke') {
    const lim = p.status === 'lunch' ? S.store.lunch_limit : S.store.smoke_limit;
    right = `<span class="tag ${p.status}" data-overlimit="${p.since}" data-lim="${lim}">${icon(p.status)}${STATUS[p.status].t} · <span data-mins="${p.since}">0</span> хв</span>`;
  } else if (p.priority) right = `<span class="tag prio">${icon('zap')}Після відмови</span>`;
  const pos = p.status === 'ready' ? p.pos : '';
  const posCell = opts.noPos ? `<div class="pos">${icon(STATUS[p.status].i)}</div>` : `<div class="pos">${pos}</div>`;
  return `<div class="item ${me ? 'me' : ''} ${p.pos === 1 ? 'lead' : ''}" data-key="${p.user_id}">${posCell}
    <div class="who"><div class="name">${esc(p.name)}</div>${opts.sub ? `<div class="sub">${opts.sub(p)}</div>` : ''}</div>${right}</div>`;
}

function queueListsHtml() {
  const ready = S.queue.filter(p => p.status === 'ready');
  const clients = S.queue.filter(p => p.status === 'client');
  return `
    <div class="section-title">Черга готових <span class="count">${ready.length}</span></div>
    <div class="list" data-flip="r">${ready.length ? ready.map(p => personRow(p, { sub: p => p.pos === 1 ? 'Зустрічає наступного клієнта' : '' })).join('') : '<div class="empty">Поки ніхто не готовий прийняти клієнта</div>'}</div>
    ${clients.length ? `<div class="section-title">З клієнтами <span class="count">${clients.length}</span></div>
      <div class="list" data-flip="c">${clients.map(p => personRow(p, { noPos: true, sub: () => 'Консультує' })).join('')}</div>` : ''}
    ${S.breaks.length ? `<div class="section-title">На перерві <span class="count">${S.breaks.length}</span></div>
      <div class="list" data-flip="b">${S.breaks.map(p => personRow(p, { noPos: true, sub: p => 'з ' + hm(p.since) })).join('')}</div>` : ''}`;
}

/** Плавне переміщення карток (FLIP) */
function flip(container, html) {
  const before = new Map();
  container.querySelectorAll('[data-key]').forEach(el => before.set(el.dataset.key + el.closest('[data-flip]')?.dataset.flip, el.getBoundingClientRect().top));
  container.innerHTML = html;
  container.querySelectorAll('[data-key]').forEach(el => {
    const k = el.dataset.key + el.closest('[data-flip]')?.dataset.flip;
    const top = before.get(k);
    if (top === undefined) { el.animate?.([{ opacity: 0, transform: 'scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' }); return; }
    const dy = top - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 2) el.animate?.([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
}

function renderQueue() {
  const v = $('#view');
  const install = installHint();
  const html = `${install}${heroHtml()}${S.closed ? '' : queueListsHtml()}`;
  flip(v, html);
  $('#actionbar').innerHTML = actionbarHtml();
}

function installHint() {
  if (localStorage.getItem('cq_hint_closed')) return '';
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const perm = 'Notification' in window ? Notification.permission : 'na';
  if (iOS && !standalone) return `<div class="hint" style="margin-bottom:12px">📲 <b>Щоб отримувати сповіщення на iPhone:</b> натисни «Поділитися» → «На початковий екран», а потім відкрий Чергу з іконки. <button class="btn ghost sm" data-hint-close>Зрозуміло</button></div>`;
  if (perm === 'default' && S.me.push_devices === 0) return `<div class="hint green" style="margin-bottom:12px; display:flex; gap:10px; align-items:center">${icon('bell', 'lg')}<div style="flex:1"><b>Увімкни сповіщення</b> — телефон підкаже, коли твоя черга.</div><button class="btn primary sm" data-push-enable>Увімкнути</button></div>`;
  return '';
}

// ---------------- завдання ----------------
function taskCard(t, admin = false) {
  const target = t.assignee ? `<span class="tag zone">${icon('user')}${esc(t.assignee)}</span>` : t.zone_name ? `<span class="tag zone">${icon('pin')}${esc(t.zone_name)}</span>` : '<span class="tag zone">Для всіх</span>';
  let meta = `${esc(t.author || '')} · ${hm(t.created_at)}`;
  if (new Date(t.created_at).toDateString() !== new Date().toDateString()) meta += ', ' + new Date(t.created_at).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
  if (t.status === 'taken') meta += ` · виконує <b>${esc(t.taken_by)}</b>`;
  if (t.status === 'done') meta += ` · ✓ <b>${esc(t.done_by)}</b> о ${hm(t.done_at)}${t.done_note ? ` — «${esc(t.done_note)}»` : ''}`;
  let actions = '';
  if (!admin && t.status === 'open') actions = `<button class="btn soft sm" data-task="take" data-id="${t.id}">Беру</button><button class="btn primary sm" data-task="done" data-id="${t.id}">${icon('check')} Виконано</button>`;
  if (!admin && t.status === 'taken') actions = `<button class="btn primary sm" data-task="done" data-id="${t.id}">${icon('check')} Виконано</button>`;
  if (admin) actions = t.status === 'done'
    ? `<button class="btn ghost sm" data-atask="reopen" data-id="${t.id}">${icon('undo')} Повернути в роботу</button>`
    : `<button class="btn ghost sm" data-atask="cancel" data-id="${t.id}">${icon('x')} Скасувати</button>`;
  return `<div class="card task ${t.status === 'done' ? 'done' : ''}"><div class="t-head">${t.urgent && t.status !== 'done' ? '<span class="tag urgent">Терміново</span>' : ''}${target}
    ${t.status === 'taken' ? '<span class="tag client">В роботі</span>' : ''}${t.status === 'done' ? '<span class="tag ready">Виконано</span>' : ''}</div>
    <div class="t-text">${esc(t.text)}</div><div class="t-meta">${meta}</div>${actions ? `<div class="t-actions">${actions}</div>` : ''}</div>`;
}

function renderTasks() {
  const open = S.tasks.filter(t => t.status !== 'done'), done = S.tasks.filter(t => t.status === 'done');
  const zones = S.me.zones.map(z => `<span class="tag zone">${icon('pin')}${esc(z.name)}</span>`).join(' ');
  $('#view').innerHTML = `
    <div class="card"><div class="muted small" style="margin-bottom:8px">Мої зони відповідальності</div>
      <div class="chips">${zones || '<span class="muted">Ще не призначені — їх призначає директор або заступник.</span>'}</div></div>
    <div class="section-title">Потрібно зробити <span class="count">${open.length}</span></div>
    <div class="stack">${open.length ? open.map(t => taskCard(t)).join('') : '<div class="card empty">Усе зроблено 👌 Нові завдання прийдуть сповіщенням.</div>'}</div>
    ${done.length ? `<div class="section-title">Виконано за добу</div><div class="stack">${done.map(t => taskCard(t)).join('')}</div>` : ''}`;
}

async function taskOp(op, id, btn) {
  if (op === 'take') {
    btn.classList.add('busy');
    try { await api(`/api/tasks/${id}/take`, {}); toast('Завдання твоє'); } catch (e) { toast(e.message, true); }
    return loadState().catch(() => {});
  }
  await sheet(`<h3>Завдання виконано?</h3><p>Можеш додати короткий коментар для директора.</p>
    <textarea id="taskNote" placeholder="Коментар (необов’язково)" maxlength="300"></textarea>`, [
    { text: `${icon('check')} Готово`, cls: 'primary', onClick: async (close, el) => {
      try { await api(`/api/tasks/${id}/done`, { note: el.querySelector('#taskNote').value }); toast('Дякую! Директор отримає сповіщення'); close(); }
      catch (e) { toast(e.message, true); }
    } },
    { text: 'Скасувати', cls: 'ghost' },
  ]);
  loadState().catch(() => {});
}

// ---------------- профіль ----------------
function renderProfile() {
  profileDirty = false;
  const m = S.me;
  $('#view').innerHTML = `
    <div class="card stack">
      <h3 style="margin:0">Профіль</h3>
      <label class="field"><span>Імʼя</span><input type="text" id="pfFirst" value="${esc(m.first_name)}" maxlength="40" autocomplete="given-name"></label>
      <label class="field"><span>Прізвище (необов’язково)</span><input type="text" id="pfLast" value="${esc(m.last_name)}" maxlength="40" autocomplete="family-name"></label>
      <button class="btn primary block" id="pfSave">Зберегти</button>
    </div>
    <div class="section-title">Сповіщення</div>
    <div class="card" id="pushCard"></div>
    <div class="section-title">Вхід з іншого пристрою</div>
    <div class="card stack">
      <div class="muted small">Відкрий сайт на іншому телефоні чи планшеті → «Увійти за кодом» і введи:</div>
      <div class="code-box">${esc(m.login_code.replace(/(.{4})/, '$1-'))}</div>
      <div class="muted small">Нікому не передавай цей код — з ним можна натискати кнопки від твого імені.</div>
    </div>
    <div class="section-title">Як встановити на телефон</div>
    <div class="card small stack">
      <div><b>iPhone (iOS 16.4+):</b> Safari → кнопка «Поділитися» → «На початковий екран». Відкривай Чергу з іконки й увімкни сповіщення.</div>
      <div><b>Android:</b> Chrome → меню ⋮ → «Додати на головний екран» або «Встановити застосунок».</div>
    </div>
    <button class="btn ghost block" id="logout" style="margin-top:14px">${icon('ended')} Вийти з акаунта</button>
    <div class="muted small" style="text-align:center;margin-top:8px">${m.role === 'admin' ? 'Роль: адміністратор' : 'Роль: продавець'}</div>`;
  updateProfileLive();
  $('#pfSave').onclick = async e => {
    e.target.classList.add('busy');
    try { await api('/api/me', { first_name: $('#pfFirst').value, last_name: $('#pfLast').value }); toast('Збережено'); profileDirty = true; await loadState(); }
    catch (err) { toast(err.message, true); } finally { e.target.classList.remove('busy'); }
  };
  $('#logout').onclick = async () => {
    const ok = await sheet('<h3>Вийти з акаунта?</h3><p>Щоб увійти знову, знадобиться код входу (він вище) або нове запрошення.</p>', [{ text: 'Вийти', cls: 'danger-solid', value: true }, { text: 'Скасувати', cls: 'ghost' }]);
    if (!ok) return;
    try { const reg = await navigator.serviceWorker?.ready; const sub = await reg?.pushManager?.getSubscription(); if (sub) { await api('/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); } } catch {}
    await api('/api/logout', {}); localStorage.removeItem(CACHE_KEY); localStorage.removeItem(REG_KEY); location.href = '/login';
  };
}

function updateProfileLive() {
  const c = $('#pushCard'); if (!c) return;
  const sup = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const perm = sup ? Notification.permission : 'na';
  let status;
  if (!sup) status = iOS && !standalone
    ? '<div class="hint">На iPhone сповіщення працюють лише після встановлення: «Поділитися» → «На початковий екран», потім відкрий з іконки.</div>'
    : '<div class="hint">Цей браузер не підтримує push-сповіщення. Спробуй Chrome або Safari.</div>';
  else if (perm === 'denied') status = '<div class="hint">Сповіщення заблоковані в налаштуваннях телефона/браузера. Дозволь їх для цього сайту й онови сторінку.</div>';
  else if (perm === 'granted' && S.me.push_devices > 0) status = `<div class="hint green">${icon('bell')} Увімкнено на ${S.me.push_devices} ${plural(S.me.push_devices, 'пристрої', 'пристроях', 'пристроях')}</div>`;
  else status = `<button class="btn primary block" data-push-enable>${icon('bell')} Увімкнути сповіщення</button>`;
  c.innerHTML = `${status}
    <label class="switch" style="margin-top:6px"><div><b>Попереджати «Ти наступний»</b><div class="muted small">Коли перед тобою залишиться один продавець</div></div><input type="checkbox" id="nnext" ${S.me.notify_next ? 'checked' : ''}></label>
    <div class="switch"><div><b>«Твоя черга!»</b><div class="muted small">Коли стаєш першим — завжди</div></div><input type="checkbox" checked disabled></div>
    ${perm === 'granted' && S.me.push_devices ? '<button class="btn soft block sm" id="pushTest" style="margin-top:6px">Надіслати тестове сповіщення</button>' : ''}`;
  $('#nnext').onchange = async e => { try { await api('/api/me', { notify_next: e.target.checked }); toast('Збережено'); } catch (err) { toast(err.message, true); e.target.checked = !e.target.checked; } };
  const t = $('#pushTest'); if (t) t.onclick = async () => { t.classList.add('busy'); try { await api('/api/push/test', {}); toast('Надіслано — перевір телефон'); } catch (e) { toast(e.message, true); } t.classList.remove('busy'); };
}

// ---------------- push ----------------
let vapidKey = null;
function b64ToU8(b64) { const p = '='.repeat((4 - b64.length % 4) % 4); const r = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); }
async function syncPush(ask) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    if (ask) toast(/iPhone|iPad/.test(navigator.userAgent) ? 'Спочатку додай Чергу на початковий екран' : 'Браузер не підтримує сповіщення', true);
    return;
  }
  if (ask) { const p = await Notification.requestPermission(); if (p !== 'granted') return toast('Сповіщення не дозволено', true); }
  if (Notification.permission !== 'granted') return;
  try {
    if (!vapidKey) vapidKey = (await api('/api/config')).vapidPublicKey;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(vapidKey) });
    await api('/api/push/subscribe', { subscription: sub.toJSON() });
    if (ask) { toast('Сповіщення увімкнено'); await loadState(); }
  } catch (e) { if (ask) toast('Не вдалося увімкнути: ' + e.message, true); }
}

// ---------------- таймери ----------------
function tick() {
  document.querySelectorAll('[data-timer]').forEach(el => el.textContent = mmss(now() - +el.dataset.timer));
  document.querySelectorAll('[data-mins]').forEach(el => el.textContent = minsSince(+el.dataset.mins));
  document.querySelectorAll('[data-overlimit]').forEach(el => el.classList.toggle('over', minsSince(+el.dataset.overlimit) > +el.dataset.lim));
  const hb = document.querySelector('.hero.break');
  if (hb) {
    const over = minsSince(+hb.dataset.since) - +hb.dataset.limit;
    hb.classList.toggle('over', over > 0);
    const pill = hb.querySelector('[data-limitpill]');
    if (pill) pill.textContent = over > 0 ? `Ліміт ${hb.dataset.limit} хв перевищено на ${over} хв` : `Ліміт ${hb.dataset.limit} хв`;
  }
  document.querySelectorAll('[data-until]').forEach(el => {
    const u = +el.dataset.until; if (!u) return;
    const left = u - now();
    if (left <= 0) { el.remove(); return; }
    const l = el.querySelector('[data-left]'); if (l) l.textContent = `доступно ще ${mmss(left)}`;
  });
  window.Admin?.tick?.();
}
setInterval(tick, 1000);

// ---------------- вхід / реєстрація ----------------
function authShell(inner) {
  $('#main').classList.add('hidden');
  const a = $('#auth'); a.classList.remove('hidden');
  a.innerHTML = `<div class="auth"><div class="brand"><div class="brand-mark">${icon('queue', 'lg')}</div><div class="brand-name"><b>COMFY</b> Черга</div></div>${inner}</div>`;
}
function showRegister(code) {
  authShell(`<h1>Вітаємо в команді!</h1><p class="lead">Вкажи, як тебе бачитимуть колеги в черзі.</p>
    <form class="card stack" id="regForm">
      <label class="field"><span>Імʼя</span><input type="text" id="rFirst" required maxlength="40" autocomplete="given-name" placeholder="Наприклад, Олег"></label>
      <label class="field"><span>Прізвище (необов’язково)</span><input type="text" id="rLast" maxlength="40" autocomplete="family-name"></label>
      <button class="btn go block xl" type="submit">Продовжити</button>
      <div class="muted small" style="text-align:center">Створюється особистий профіль — ніхто інший не зможе натискати кнопки від твого імені.</div>
    </form>
    <button class="btn ghost block" style="margin-top:10px" id="toLogin">У мене вже є профіль — увійти за кодом</button>`);
  $('#toLogin').onclick = () => { history.replaceState(null, '', '/login'); showLogin(); };
  $('#regForm').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter; b.classList.add('busy');
    try { const reg = { code, first_name: $('#rFirst').value.trim(), last_name: $('#rLast').value.trim() }; await api('/api/register', reg); try { localStorage.setItem(REG_KEY, JSON.stringify(reg)); } catch {} history.replaceState(null, '', '/'); await start(); }
    catch (err) { toast(err.message, true); b.classList.remove('busy'); }
  };
}
function showLogin() {
  authShell(`<h1>Вхід</h1><p class="lead">Введи свій код входу — він є в профілі на іншому пристрої. Або попроси директора показати його.</p>
    <form class="card stack" id="loginForm">
      <label class="field"><span>Код входу</span><input type="text" id="lCode" class="codeinput" required maxlength="12" autocomplete="one-time-code" autocapitalize="characters" placeholder="XXXX-XXXX"></label>
      <button class="btn primary block xl" type="submit">Увійти</button>
    </form>
    <div class="hint" style="margin-top:14px">Новий працівник? Відкрий посилання-запрошення, яке надіслав директор або заступник.</div>`);
  $('#loginForm').onsubmit = async e => {
    e.preventDefault(); const b = e.submitter; b.classList.add('busy');
    try { await api('/api/login', { code: $('#lCode').value }); history.replaceState(null, '', '/'); await start(); }
    catch (err) { toast(err.message, true); b.classList.remove('busy'); }
  };
}

// ---------------- події інтерфейсу ----------------
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (t) return setTab(t.dataset.tab);
  const a = e.target.closest('[data-act]');
  if (a) {
    if (a.dataset.act === 'refuse') return confirmRefuse(a);
    if (a.dataset.act === 'end') return confirmEnd(a);
    return act(a.dataset.act, a);
  }
  const tk = e.target.closest('[data-task]'); if (tk) return taskOp(tk.dataset.task, tk.dataset.id, tk);
  if (e.target.closest('[data-push-enable]')) return syncPush(true);
  if (e.target.closest('[data-hint-close]')) { localStorage.setItem('cq_hint_closed', '1'); render(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !S) return;
  loadState().catch(() => {});
  if (!es || es.readyState === 2) connectStream();
});
window.addEventListener('online', () => { loadState().catch(() => {}); connectStream(); });
window.addEventListener('offline', () => setOnline(false));
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'refresh') loadState().catch(() => {}); });

// ---------------- старт ----------------
async function start() {
  $('#auth').classList.add('hidden');
  $('#main').classList.remove('hidden');
  $('#brandMark').innerHTML = icon('queue', 'lg');
  await loadState();
  if (location.pathname === '/admin' && S.me.role === 'admin') { tab = ''; setTab('admin'); }
  else { const qt = new URLSearchParams(location.search).get('tab'); if (qt && ['tasks', 'profile'].includes(qt)) { tab = ''; setTab(qt); } }
  connectStream();
  syncPush(false);
}

async function boot() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const url = new URL(location.href);
  const login = url.searchParams.get('login');
  const join = location.pathname.match(/^\/join\/([A-Za-z0-9]+)/);
  if (login) { url.searchParams.delete('login'); history.replaceState(null, '', url.pathname + url.search); }
  try {
    if (join) {
      // уже увійшов? тоді просто відкриваємо чергу
      try { await api('/api/state'); history.replaceState(null, '', '/'); return await start(); } catch (e) { if (e.status !== 401) throw e; }
      return showRegister(join[1]);
    }
    await start();
  } catch (e) {
    if (e.status === 401) {
      if (login) { try { await api('/api/login', { code: login }); return await start(); } catch {} }
      if (await autoReregister()) { try { return await start(); } catch {} }
      return showLogin();
    }
    // офлайн під час запуску — показуємо збережений стан
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      S = JSON.parse(cached);
      $('#main').classList.remove('hidden'); $('#brandMark').innerHTML = icon('queue', 'lg');
      online = true; setOnline(false); render();
      connectStream();
    } else {
      authShell('<div class="card empty">Немає з’єднання з сервером. Перевір інтернет і онови сторінку.</div>');
    }
  }
}

window.CQ = { $, esc, icon, api, toast, sheet, plural, hm, minsSince, mmss, rid, tag, STATUS, taskCard, get S() { return S; }, loadState, dayLabel };
window.addEventListener('DOMContentLoaded', boot);
