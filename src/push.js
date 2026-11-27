// Web Push (VAPID). Ключі генеруються автоматично при першому запуску й зберігаються в БД,
// або беруться зі змінних середовища VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY.
const webpush = require('web-push');
const { db } = require('./db');

function loadKeys() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  }
  if (process.env.APP_SECRET) {
    // Стабільні ключі з секрету: підписки на сповіщення переживають перезапуск сервера
    const priv = require('crypto').createHash('sha256').update(process.env.APP_SECRET + ':vapid').digest();
    const ecdh = require('crypto').createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    return { publicKey: ecdh.getPublicKey().toString('base64url'), privateKey: priv.toString('base64url') };
  }
  const row = db.prepare("SELECT v FROM kv WHERE k='vapid'").get();
  if (row) return JSON.parse(row.v);
  const keys = webpush.generateVAPIDKeys();
  db.prepare("INSERT INTO kv(k,v) VALUES ('vapid',?)").run(JSON.stringify(keys));
  return keys;
}

const keys = loadKeys();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:queue@example.com', keys.publicKey, keys.privateKey);

const subsOf = db.prepare('SELECT * FROM push_subs WHERE user_id=?');
const delSub = db.prepare('DELETE FROM push_subs WHERE id=?');

/** Надсилає повідомлення на всі пристрої працівника. Не блокує чергу. */
async function sendToUser(userId, payload) {
  const subs = subsOf.all(userId);
  const body = JSON.stringify(payload);
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 120, urgency: 'high' });
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) delSub.run(s.id); // підписка більше не дійсна
      else console.warn('push error', err.statusCode || err.message);
    }
  }));
  return subs.length;
}

module.exports = { publicKey: keys.publicKey, sendToUser };
