// Сценарний тест логіки черги через API.
// Запуск: BASE=http://localhost:3999 ADMIN=<код> SELLER=<код> node test/scenario.js
const BASE = process.env.BASE || 'http://localhost:3000';
const assert = (c, m) => { if (!c) { console.error('❌', m); process.exitCode = 1; } else console.log('✅', m); };

function client() {
  let cookie = '';
  const call = async (method, path, body) => {
    const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ...j };
  };
  return { get: p => call('GET', p), post: (p, b) => call('POST', p, b) };
}
const names = s => s.queue.map(x => x.name + (x.status === 'client' ? '*' : '')).join(' → ');

(async () => {
  const boss = client();
  await boss.post('/api/register', { code: process.env.ADMIN, first_name: 'Директор' });
  await boss.post('/api/admin/settings', { close_time: '23:59', refusal_window: 5 });
  const ppl = {};
  for (const n of ['Олег', 'Каріна', 'Михайло', 'Анна']) {
    ppl[n] = client();
    const r = await ppl[n].post('/api/register', { code: process.env.SELLER, first_name: n });
    assert(r.ok, `реєстрація ${n}`);
  }
  const act = (n, action, extra = {}) => ppl[n].post('/api/act', { action, ...extra });
  const st = () => ppl['Анна'].get('/api/state');

  // подвійне натискання join з однаковим rid
  await Promise.all([act('Олег', 'join', { rid: 'x1' }), act('Олег', 'join', { rid: 'x1' }), act('Олег', 'join')]);
  for (const n of ['Каріна', 'Михайло', 'Анна']) await act(n, 'join');
  let s = await st();
  assert(names(s) === 'Олег → Каріна → Михайло → Анна', 'початок: ' + names(s));
  assert(s.me_entry.pos === 4 && s.me_entry.behind === 'Михайло', 'Анна №4, стоїть за Михайлом');

  let r = await act('Каріна', 'take');
  assert(r.status === 409, 'не перший не може взяти клієнта: ' + r.error);

  // одночасне натискання першим двічі
  await Promise.all([act('Олег', 'take'), act('Олег', 'take')]);
  s = await st();
  assert(names(s) === 'Каріна → Михайло → Анна → Олег*', 'Олег взяв клієнта: ' + names(s));
  await act('Каріна', 'take');
  s = await st();
  assert(names(s) === 'Михайло → Анна → Олег* → Каріна*', 'Каріна взяла: ' + names(s));
  await act('Олег', 'finish');
  s = await st();
  assert(names(s) === 'Михайло → Анна → Олег → Каріна*', 'Олег завершив, стоїть на місці: ' + names(s));
  assert(s.readyCount === 3 && s.queue.find(x => x.name === 'Олег').pos === 3, 'Олег №3 серед готових');

  // відмова → перше місце
  r = await act('Каріна', 'refuse');
  s = await st();
  assert(names(s) === 'Каріна → Михайло → Анна → Олег', 'Каріна повернулась першою: ' + names(s));
  r = await act('Каріна', 'refuse');
  assert(r.status === 400, 'повторна відмова недоступна');

  // дві відмови майже одночасно
  await act('Каріна', 'take'); await act('Михайло', 'take');
  await Promise.all([act('Каріна', 'refuse'), act('Михайло', 'refuse')]);
  s = await st();
  const top2 = s.queue.slice(0, 2).map(x => x.name).sort().join(',');
  assert(top2 === 'Каріна,Михайло' && s.queue[2].name === 'Анна', 'обидва після відмови попереду звичайної черги: ' + names(s));

  // перерва
  r = await act(s.queue[0].name, 'lunch');
  s = await st();
  assert(s.breaks.length === 1 && s.breaks[0].status === 'lunch', 'обід: вийшов з черги');
  const luncher = s.breaks[0].name;
  await act(luncher, 'back');
  s = await st();
  assert(s.queue.at(-1).name === luncher, 'після обіду — в кінець: ' + names(s));

  // перерва під час консультації — заборонено
  const first = s.queue[0].name;
  await act(first, 'take');
  r = await act(first, 'smoke');
  assert(r.status === 400, 'перекур з відкритою консультацією заборонено');
  await act(first, 'finish');

  // застарілий день
  r = await act('Анна', 'take', { day: '2000-01-01' });
  assert(r.status === 409, 'дія зі старого екрана (інший день) відхилена');

  // адмін: змінити порядок без причини / з причиною
  s = await st();
  const last = s.queue.at(-1);
  r = await boss.post('/api/admin/act', { action: 'move', user_id: last.user_id, dir: 'top' });
  assert(r.status === 400, 'без причини не можна');
  r = await boss.post('/api/admin/act', { action: 'move', user_id: last.user_id, dir: 'top', reason: 'Знає продукт' });
  s = await st();
  assert(s.queue[0].name === last.name, 'адмін підняв на перше місце');
  r = await ppl['Олег'].post('/api/admin/act', { action: 'move', user_id: last.user_id, dir: 'bottom', reason: 'x' });
  assert(r.status === 403, 'продавець не має доступу до адмінки');

  // завдання по зоні
  const ov = await boss.get('/api/admin/overview');
  const zone = ov.zones[0];
  await boss.post('/api/admin/users/' + ov.staff.find(x => x.first_name === 'Анна').id, { zones: [zone.id] });
  r = await boss.post('/api/admin/tasks', { text: 'Поправити цінники на iPhone 16', zone_id: zone.id, urgent: true });
  assert(r.ok, 'завдання створено, push отримують: ' + r.notified);
  s = await st();
  assert(s.tasks.length === 1 && s.tasks[0].zone_name === zone.name, 'Анна бачить завдання своєї зони');
  const so = await ppl['Олег'].get('/api/state');
  assert(so.tasks.length === 0, 'Олег не бачить завдання чужої зони');
  r = await ppl['Анна'].post(`/api/tasks/${s.tasks[0].id}/done`, { note: 'Готово' });
  assert(r.ok, 'Анна виконала завдання');

  // закриття дня
  await boss.post('/api/admin/act', { action: 'close_day' });
  s = await st();
  assert(s.closed && s.queue.length === 0, 'день закрито, черга порожня');
  r = await act('Олег', 'join');
  assert(r.status === 409, 'після закриття приєднатися не можна');
  const ov2 = await boss.get('/api/admin/overview');
  assert(ov2.events.length > 10, 'історія збережена: ' + ov2.events.length + ' подій');
  console.log('\nОстанні події:\n' + ov2.events.slice(0, 6).map(e => '  ' + new Date(e.ts).toLocaleTimeString('uk-UA') + ' — ' + e.text + (e.reason ? ` (причина: ${e.reason})` : '')).join('\n'));
})();
