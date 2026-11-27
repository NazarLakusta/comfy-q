const { db } = require('./db');
const { code, derivedCode } = require('./util');

function createStore(name, closeTime = '21:30') {
  // Перший магазин при заданому APP_SECRET отримує сталі коди — посилання не змінюються після перезапуску сервера
  const first = !db.prepare('SELECT 1 FROM stores LIMIT 1').get() && process.env.APP_SECRET;
  const c = first ? [derivedCode('seller', 10), derivedCode('admin', 10), derivedCode('board', 16)] : [code(10), code(10), code(16)];
  const r = db.prepare('INSERT INTO stores(name, seller_code, admin_code, board_key, close_time, created_at) VALUES (?,?,?,?,?,?)')
    .run(name, ...c, closeTime, Date.now());
  const sid = r.lastInsertRowid;
  const ins = db.prepare('INSERT INTO zones(store_id, name) VALUES (?,?)');
  for (const z of ['Смартфони', 'Ноутбуки та ПК', 'ТВ та аудіо', 'Велика побутова техніка', 'Дрібна техніка', 'Аксесуари', 'Каса / видача']) ins.run(sid, z);
  return db.prepare('SELECT * FROM stores WHERE id=?').get(sid);
}

function links(store, base) {
  return {
    seller: `${base}/join/${store.seller_code}`,
    admin: `${base}/join/${store.admin_code}`,
    board: `${base}/board/${store.board_key}`,
  };
}

function printLinks(store, base) {
  const l = links(store, base);
  console.log(`\n=== ${store.name} ===`);
  console.log(`Запрошення для директора/заступника (адмін): ${l.admin}`);
  console.log(`Запрошення для продавців:                    ${l.seller}`);
  console.log(`Екран для планшета (тільки перегляд):        ${l.board}\n`);
}

function ensureFirstStore(base) {
  let s = db.prepare('SELECT * FROM stores ORDER BY id LIMIT 1').get();
  if (!s) {
    s = createStore(process.env.STORE_NAME || 'COMFY');
    console.log('Створено перший магазин.');
    printLinks(s, base);
  } else if (!db.prepare("SELECT 1 FROM users WHERE store_id=? AND role='admin'").get(s.id)) {
    printLinks(s, base); // поки немає жодного адміністратора — показувати посилання при кожному запуску
  }
}

module.exports = { createStore, links, printLinks, ensureFirstStore };
