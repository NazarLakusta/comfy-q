const crypto = require('crypto');

const TZ = 'Europe/Kyiv';
let tz = TZ;
try { new Intl.DateTimeFormat('en', { timeZone: TZ }); } catch { tz = 'Europe/Kiev'; }

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Поточна дата й час у Києві: { day: 'YYYY-MM-DD', hm: 'HH:MM' } */
function kyiv(ts = Date.now()) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}
function hm(ts) { return kyiv(ts).hm; }

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function code(n = 8) {
  const b = crypto.randomBytes(n);
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}
/** Стабільний код із секрету (щоб посилання не змінювались після перезапуску на Render). */
function derivedCode(label, n) {
  const b = crypto.createHash('sha256').update(String(process.env.APP_SECRET) + ':' + label).digest();
  let s = '';
  for (let i = 0; i < n; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}
function token() { return crypto.randomBytes(32).toString('base64url'); }

class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

function displayName(u) {
  return u.first_name + (u.last_name ? ' ' + u.last_name.trim()[0] + '.' : '');
}

module.exports = { TZ: tz, kyiv, hm, code, derivedCode, token, ApiError, displayName };
