// Допоміжні команди:
//   node src/cli.js links                 — показати посилання-запрошення всіх магазинів
//   node src/cli.js new-store "Назва"     — створити ще один магазин
const { db } = require('./db');
const { createStore, printLinks } = require('./bootstrap');

const base = ((process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL) || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/$/, '');
const [cmd, arg] = process.argv.slice(2);

if (cmd === 'links') {
  const stores = db.prepare('SELECT * FROM stores').all();
  if (!stores.length) console.log('Магазинів ще немає — запусти сервер (npm start) або створи: node src/cli.js new-store "Назва"');
  stores.forEach(s => printLinks(s, base));
} else if (cmd === 'new-store') {
  if (!arg) { console.log('Вкажи назву: node src/cli.js new-store "COMFY Львів"'); process.exit(1); }
  printLinks(createStore(arg), base);
} else {
  console.log('Команди: links | new-store "Назва"');
}
