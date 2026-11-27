/* COMFY Черга — панель директора / заступника */
'use strict';
(() => {
  const C = window.CQ;
  const { esc, icon, api, toast, sheet, plural, hm, rid, tag, STATUS } = C;
  let view = null, O = null, sub = 'now', lastKey = '', logDay = null, taskFilter = 'open', busy = false;

  const SUBS = [['now', 'Зараз'], ['tasks', 'Завдання'], ['team', 'Команда'], ['log', 'Журнал'], ['settings', 'Налаштування']];
  const TEMPLATES = ['Поправити цінники', 'Викласти товар на вітрину', 'Навести лад на полиці', 'Перевірити демо-зразки', 'Зарядити демо-пристрої', 'Прибрати упаковку', 'Перевірити залишки', 'Оновити акційні цінники'];
  const REASONS = ['Помилкове натискання', 'Забув відмітитись', 'Клієнт попросив саме його', 'Знає товар/зону', 'Повернувся раніше', 'Вказівка директора'];

  function mount(v) {
    view = v; lastKey = '';
    v.innerHTML = `<div class="seg" id="admSeg" style="margin-bottom:14px">${SUBS.map(([k, t]) => `<button data-sub="${k}" class="${k === sub ? 'on' : ''}">${t}</button>`).join('')}</div><div id="adm"><div class="card empty">Завантаження…</div></div>`;
    v.querySelector('#admSeg').onclick = e => {
      const b = e.target.closest('[data-sub]'); if (!b) return;
      sub = b.dataset.sub;
      v.querySelectorAll('#admSeg button').forEach(x => x.classList.toggle('on', x === b));
      draw(true);
    };
    refresh(true);
  }

  async function refresh(force) {
    if (!view || !document.body.contains(view) || !C.S) return;
    const key = C.S.version + '|' + (logDay || '');
    if (!force && key === lastKey) return;
    if (busy) return; busy = true;
    try {
      O = await api('/api/admin/overview' + (logDay ? '?day=' + logDay : ''));
      lastKey = key;
      draw(false);
    } catch (e) { if (e.status) toast(e.message, true); }
    finally { busy = false; }
  }

  function draw(subChanged) {
    const el = view?.querySelector('#adm'); if (!el || !O) return;
    if (sub === 'now') el.innerHTML = nowHtml();
    if (sub === 'tasks') { if (subChanged || !el.querySelector('#tForm')) { el.innerHTML = tasksShell(); bindTaskForm(); } el.querySelector('#tList').innerHTML = taskListHtml(); }
    if (sub === 'team') el.innerHTML = teamHtml();
    if (sub === 'log') { if (subChanged || !el.querySelector('#logList')) { el.innerHTML = logShell(); bindLog(); } el.querySelector('#logList').innerHTML = logListHtml(); }
    if (sub === 'settings') { if (subChanged || !el.querySelector('#setForm')) { el.innerHTML = settingsHtml(); bindSettings(); } }
    window.scrollY; // no-op
  }

  // ================= ЗАРАЗ =================
  function nowHtml() {
    const s = O.state;
    const ready = s.queue.filter(p => p.status === 'ready'), cl = s.queue.filter(p => p.status === 'client');
    const onShiftIds = new Set([...s.queue, ...s.breaks].map(p => p.user_id));
    const off = O.staff.filter(u => u.active && !onShiftIds.has(u.id));
    const endedIds = new Set(s.ended.map(p => p.user_id));
    const statRows = O.staff.filter(u => O.stats[u.id]).map(u => {
      const st = O.stats[u.id];
      return `<tr><td>${esc(u.name)}</td><td class="n">${st.clients}</td><td class="n">${st.refused}</td><td class="n">${st.avgConsultMin ?? '—'}</td><td class="n">${st.lunchMin}</td><td class="n">${st.smokeMin}</td></tr>`;
    }).join('');
    let idx = 0;
    return `
      ${s.closed ? `<div class="card" style="margin-bottom:14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1"><b>Зміну на сьогодні закрито.</b><div class="muted small">Черга порожня. Продавці приєднаються знову завтра.</div></div><button class="btn soft sm" data-adm="reopen">Відкрити зміну знову</button></div>` : ''}
      <div class="kpis">
        <div class="kpi g"><b>${s.readyCount}</b><span>Готові до клієнта</span></div>
        <div class="kpi b"><b>${cl.length}</b><span>З клієнтами</span></div>
        <div class="kpi y"><b>${s.breaks.length}</b><span>На перерві</span></div>
        <div class="kpi"><b>${s.onShift}</b><span>Усього на зміні</span></div>
      </div>
      <div class="admin-grid" style="margin-top:6px">
        <div>
          <div class="section-title">Черга зараз <span class="muted small" style="text-transform:none;letter-spacing:0">натисни на людину, щоб змінити</span></div>
          <div class="list">${s.queue.length ? s.queue.map(p => adminRow(p, ++idx)).join('') : '<div class="empty">Черга порожня</div>'}</div>
          ${s.breaks.length ? `<div class="section-title">На перерві <span class="count">${s.breaks.length}</span></div><div class="list">${s.breaks.map(p => adminRow(p)).join('')}</div>` : ''}
          ${off.length ? `<div class="section-title">Не в черзі <span class="count">${off.length}</span></div><div class="list">${off.map(u => `
            <div class="item" data-person="${u.id}" style="cursor:pointer"><div class="pos">${icon(endedIds.has(u.id) ? 'ended' : 'user')}</div>
              <div class="who"><div class="name">${esc(u.name)}</div><div class="sub">${endedIds.has(u.id) ? 'Завершив зміну' : 'Сьогодні не приєднувався'}${u.title ? ' · ' + esc(u.title) : ''}</div></div>
              <button class="iconbtn">${icon('more')}</button></div>`).join('')}</div>` : ''}
        </div>
        <div>
          <div class="section-title">Статистика за сьогодні</div>
          <div class="card" style="padding:6px 8px">${statRows ? `<div class="scroll-x"><table class="table"><thead><tr><th>Працівник</th><th>Клієнти</th><th>Відмови</th><th>Сер. конс., хв</th><th>Обід, хв</th><th>Перекур, хв</th></tr></thead><tbody>${statRows}</tbody></table></div>` : '<div class="empty">Ще немає консультацій сьогодні</div>'}</div>
          <div class="section-title">Останні події <button class="btn ghost sm" data-gosub="log" style="min-height:28px">Увесь журнал →</button></div>
          <div class="list">${O.events.slice(0, 8).map(evHtml).join('') || '<div class="empty">Подій ще немає</div>'}</div>
          ${s.closed ? '' : `<button class="btn danger block" data-adm="close" style="margin-top:18px">${icon('ended')} Закрити зміну зараз</button>`}
        </div>
      </div>`;
  }

  function adminRow(p, n) {
    const u = O.staff.find(x => x.id === p.user_id);
    let right = '';
    if (p.status === 'ready') right = p.priority ? `<span class="tag prio">${icon('zap')}Після відмови</span>` : tag('ready');
    if (p.status === 'client') right = `<span class="tag client">${icon('client')}<span data-mins="${p.consult_started || p.since}">0</span> хв</span>`;
    if (p.status === 'lunch' || p.status === 'smoke') {
      const lim = p.status === 'lunch' ? O.state.store.lunch_limit : O.state.store.smoke_limit;
      right = `<span class="tag ${p.status}" data-overlimit="${p.since}" data-lim="${lim}">${icon(p.status)}${STATUS[p.status].t} · <span data-mins="${p.since}">0</span> хв</span>`;
    }
    const zones = (u?.zones || []).map(z => O.zones.find(x => x.id === z)?.name).filter(Boolean).join(', ');
    const posCell = n ? `<div class="pos">${p.status === 'ready' ? p.pos : icon('client')}</div>` : `<div class="pos">${icon(p.status)}</div>`;
    return `<div class="item ${p.pos === 1 ? 'lead' : ''}" data-person="${p.user_id}" style="cursor:pointer">${posCell}
      <div class="who"><div class="name">${esc(p.name)}</div><div class="sub">${p.status === 'ready' && p.pos === 1 ? 'Зустрічає наступного клієнта' : (p.status === 'lunch' || p.status === 'smoke') ? 'з ' + hm(p.since) : ''}${zones ? (p.status === 'ready' && p.pos === 1 ? ' · ' : '') + esc(zones) : ''}</div></div>
      ${right}<button class="iconbtn" aria-label="Дії">${icon('more')}</button></div>`;
  }

  function evHtml(e) {
    const adminEv = e.reason || e.type.startsWith('admin') || e.type === 'day_closed';
    return `<div class="ev ${adminEv ? 'admin' : ''}"><time>${hm(e.ts)}</time><div>${esc(e.text)}${e.reason ? `<span class="reason">Причина: ${esc(e.reason)}</span>` : ''}</div></div>`;
  }

  async function personMenu(uid) {
    const s = O.state, u = O.staff.find(x => x.id === uid);
    const p = [...s.queue, ...s.breaks, ...s.ended].find(x => x.user_id === uid);
    const st = p?.status;
    const inQ = st === 'ready' || st === 'client';
    const opts = [];
    if (s.closed) return toast('Зміну закрито — змінювати чергу не можна', true);
    if (inQ) {
      opts.push({ text: `${icon('top')} На перше місце`, value: ['move', { dir: 'top' }, 'на перше місце'] });
      opts.push({ text: `${icon('up')} На одне місце вгору`, value: ['move', { dir: 'up' }, 'вгору'] });
      opts.push({ text: `${icon('down')} На одне місце вниз`, value: ['move', { dir: 'down' }, 'вниз'] });
      opts.push({ text: `${icon('bottom')} У кінець черги`, value: ['move', { dir: 'bottom' }, 'у кінець'] });
    }
    if (st === 'ready') opts.push({ text: `${icon('client')} Оформити клієнта поза чергою`, cls: 'soft', value: ['take', {}, 'клієнт поза чергою'] });
    if (st === 'client') opts.push({ text: `${icon('check')} Завершити консультацію (лишити на місці)`, cls: 'soft', value: ['status', { status: 'ready' }, 'завершити консультацію'] });
    if (!inQ) opts.push({ text: `${icon('play')} ${p && st !== 'ended' ? 'Повернути в чергу (у кінець)' : 'Додати в чергу'}`, cls: 'soft', value: ['status', { status: 'ready' }, 'додати в чергу'] });
    if (st !== 'lunch' && p && st !== 'ended') opts.push({ text: `${icon('lunch')} Відправити на обід`, cls: 'warn', value: ['status', { status: 'lunch' }, 'обід'] });
    if (st !== 'smoke' && p && st !== 'ended') opts.push({ text: `${icon('smoke')} Відправити на перекур`, cls: 'warn', value: ['status', { status: 'smoke' }, 'перекур'] });
    if (p && st !== 'ended') opts.push({ text: `${icon('ended')} Завершити зміну`, cls: 'danger', value: ['status', { status: 'ended' }, 'завершити зміну'] });
    opts.push({ text: 'Закрити', cls: 'ghost', value: null });
    const choice = await sheet(`<h3>${esc(u?.name || p?.name)}</h3><p>${st ? 'Зараз: ' + STATUS[st].t.toLowerCase() + (st === 'ready' ? `, №${p.pos} серед готових` : '') : 'Сьогодні не на зміні'}</p>`, opts);
    if (!choice) return;
    const [action, extra, label] = choice;
    const reason = await askReason(`${u?.name || ''}: ${label}`);
    if (!reason) return;
    try {
      await api('/api/admin/act', { action, user_id: uid, reason, rid: rid(), ...extra });
      toast('Готово. Зміна записана в історію');
      await C.loadState();
      refresh(true);
    } catch (e) { toast(e.message, true); }
  }

  function askReason(title) {
    return sheet(`<h3>${esc(title)}</h3><p>Вкажи причину — вона збережеться в журналі разом з твоїм імʼям.</p>
      <div class="chips" style="margin-bottom:12px">${REASONS.map(r => `<button class="chip" type="button" onclick="this.closest('.sheet').querySelector('#reason').value=this.textContent;this.parentNode.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===this))">${r}</button>`).join('')}</div>
      <input type="text" id="reason" placeholder="Причина" maxlength="200">`, [
      { text: 'Підтвердити', cls: 'primary', onClick: (close, el) => { const v = el.querySelector('#reason').value.trim(); if (!v) return toast('Вкажи причину', true); close(v); } },
      { text: 'Скасувати', cls: 'ghost' },
    ]);
  }

  // ================= ЗАВДАННЯ =================
  function tasksShell() {
    const sellers = O.staff.filter(u => u.active);
    return `<div class="admin-grid">
      <form class="card stack" id="tForm" autocomplete="off">
        <h3 style="margin:0">Нове завдання</h3>
        <div class="chips">${TEMPLATES.map(t => `<button type="button" class="chip" data-tpl>${t}</button>`).join('')}</div>
        <label class="field"><span>Що потрібно зробити?</span><textarea id="tText" maxlength="500" placeholder="Напр.: Поправити цінники на iPhone 16 у вітрині біля входу"></textarea></label>
        <div><div class="muted small" style="margin:0 0 6px 2px;font-weight:600">Кому</div>
          <div class="seg" id="tTarget"><button type="button" data-t="zone" class="on">${icon('pin')} Зоні</button><button type="button" data-t="user">${icon('user')} Працівнику</button><button type="button" data-t="all">Усім</button></div></div>
        <select id="tZone">${O.zones.map(z => `<option value="${z.id}">${esc(z.name)} — ${O.staff.filter(u => u.active && u.zones.includes(z.id)).length} осіб</option>`).join('') || '<option value="">Спочатку створи зони у «Команда»</option>'}</select>
        <select id="tUser" class="hidden">${sellers.map(u => `<option value="${u.id}">${esc(u.name)}${u.title ? ' · ' + esc(u.title) : ''}</option>`).join('')}</select>
        <label class="switch"><div><b>Терміново</b><div class="muted small">Червона позначка й «🔴» у сповіщенні</div></div><input type="checkbox" id="tUrgent"></label>
        <button class="btn primary block" type="submit">${icon('bell')} Надіслати завдання</button>
        <div class="muted small">Сповіщення отримають працівники цієї зони, які зараз на зміні. Якщо з зони нікого немає — усі, хто закріплений за зоною.</div>
      </form>
      <div>
        <div class="seg" id="tFilter" style="margin-bottom:12px"><button data-f="open" class="${taskFilter === 'open' ? 'on' : ''}">Активні</button><button data-f="done" class="${taskFilter === 'done' ? 'on' : ''}">Виконані за 7 днів</button></div>
        <div class="stack" id="tList"></div>
      </div></div>`;
  }
  function taskListHtml() {
    const list = O.tasks.filter(t => taskFilter === 'open' ? t.status !== 'done' : t.status === 'done');
    return list.length ? list.map(t => C.taskCard(t, true)).join('') : `<div class="card empty">${taskFilter === 'open' ? 'Активних завдань немає' : 'Ще нічого не виконано'}</div>`;
  }
  function bindTaskForm() {
    const f = view.querySelector('#tForm');
    let target = 'zone';
    f.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => { const t = f.querySelector('#tText'); t.value = b.textContent + (t.value ? '. ' + t.value : ': '); t.focus(); });
    f.querySelector('#tTarget').onclick = e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      target = b.dataset.t;
      f.querySelectorAll('#tTarget button').forEach(x => x.classList.toggle('on', x === b));
      f.querySelector('#tZone').classList.toggle('hidden', target !== 'zone');
      f.querySelector('#tUser').classList.toggle('hidden', target !== 'user');
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const btn = f.querySelector('[type=submit]'); btn.classList.add('busy');
      try {
        const body = { text: f.querySelector('#tText').value, urgent: f.querySelector('#tUrgent').checked };
        if (target === 'zone') body.zone_id = f.querySelector('#tZone').value;
        if (target === 'user') body.assignee_id = f.querySelector('#tUser').value;
        const r = await api('/api/admin/tasks', body);
        toast(r.notified ? `Надіслано: ${r.notified} ${plural(r.notified, 'людина', 'людини', 'людей')}` : 'Завдання створено (зараз нікому сповістити)');
        f.querySelector('#tText').value = ''; f.querySelector('#tUrgent').checked = false;
        taskFilter = 'open'; view.querySelectorAll('#tFilter button').forEach(x => x.classList.toggle('on', x.dataset.f === 'open'));
        refresh(true);
      } catch (err) { toast(err.message, true); } finally { btn.classList.remove('busy'); }
    };
    view.querySelector('#tFilter').onclick = e => {
      const b = e.target.closest('[data-f]'); if (!b) return;
      taskFilter = b.dataset.f;
      view.querySelectorAll('#tFilter button').forEach(x => x.classList.toggle('on', x === b));
      view.querySelector('#tList').innerHTML = taskListHtml();
    };
  }

  // ================= КОМАНДА =================
  function teamHtml() {
    const L = O.links;
    const link = (title, sub, url, kind) => `<div class="linkrow"><div class="who"><b>${title}</b><div class="muted small">${sub}</div><code>${esc(url)}</code></div>
      <button class="iconbtn" data-copy="${esc(url)}" title="Копіювати">${icon('copy')}</button><button class="btn soft sm" data-qr="${esc(url)}" data-qrt="${esc(title)}">QR</button><button class="iconbtn" data-regen="${kind}" title="Створити нове посилання">${icon('undo')}</button></div>`;
    const zoneName = id => O.zones.find(z => z.id === id)?.name;
    return `<div class="admin-grid">
      <div>
        <div class="section-title">Працівники <span class="count">${O.staff.filter(u => u.active).length}</span></div>
        <div class="list">${O.staff.map(u => `<div class="item" data-staff="${u.id}" style="cursor:pointer;${u.active ? '' : 'opacity:.5'}">
          <div class="pos">${icon(u.role === 'admin' ? 'admin' : 'user')}</div>
          <div class="who"><div class="name">${esc(u.name)}${u.title ? ` <span class="muted small" style="font-weight:500">· ${esc(u.title)}</span>` : ''}</div>
            <div class="sub">${u.active ? (u.zones.map(zoneName).filter(Boolean).join(', ') || 'Зони не призначені') : 'Доступ вимкнено'}</div></div>
          ${u.role === 'admin' ? '<span class="tag client">Адмін</span>' : ''}${u.push_devices ? `<span class="tag ready" title="Сповіщення">${icon('bell')}${u.push_devices}</span>` : '<span class="tag ended" title="Сповіщення не увімкнені">' + icon('bell') + '0</span>'}
        </div>`).join('')}</div>
      </div>
      <div>
        <div class="section-title">Запрошення</div>
        <div class="card" style="padding:6px 16px">
          ${link('Для продавців', 'Надішли в робочий чат', L.seller, 'seller')}
          ${link('Для директора / заступника', 'Дає права адміністратора — не публікуй у загальний чат', L.admin, 'admin')}
          ${link('Табло для планшета', 'Тільки перегляд черги, без входу', L.board, 'board')}
        </div>
        <div class="section-title">Зони відповідальності <button class="btn ghost sm" data-zone-add style="min-height:28px">${icon('plus')} Додати</button></div>
        <div class="list">${O.zones.map(z => `<div class="item"><div class="pos">${icon('pin')}</div><div class="who"><div class="name">${esc(z.name)}</div>
          <div class="sub">${O.staff.filter(u => u.active && u.zones.includes(z.id)).map(u => esc(u.name)).join(', ') || 'Ніхто не закріплений'}</div></div>
          <button class="iconbtn" data-zone-edit="${z.id}">${icon('more')}</button></div>`).join('') || '<div class="empty">Зон ще немає</div>'}</div>
      </div></div>`;
  }

  async function staffMenu(id) {
    const u = O.staff.find(x => x.id === id); if (!u) return;
    const me = C.S.me.id === u.id;
    await sheet(`<h3>${esc(u.name)}</h3>
      <div class="stack">
        <div class="row"><label class="field"><span>Імʼя</span><input type="text" id="sFirst" value="${esc(u.first_name)}"></label><label class="field"><span>Прізвище</span><input type="text" id="sLast" value="${esc(u.last_name)}"></label></div>
        <label class="field"><span>Посада / примітка</span><input type="text" id="sTitle" value="${esc(u.title)}" placeholder="Напр.: Старший продавець, Заступник"></label>
        <div><div class="muted small" style="font-weight:600;margin:0 0 6px 2px">Зони відповідальності</div>
          <div class="chips" id="sZones">${O.zones.map(z => `<button type="button" class="chip ${u.zones.includes(z.id) ? 'on' : ''}" data-z="${z.id}" onclick="this.classList.toggle('on')">${esc(z.name)}</button>`).join('') || '<span class="muted small">Створи зони праворуч</span>'}</div></div>
        <div><div class="muted small" style="font-weight:600;margin:0 0 6px 2px">Роль</div>
          <div class="seg" id="sRole"><button type="button" data-r="seller" class="${u.role === 'seller' ? 'on' : ''}" onclick="this.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===this))">Продавець</button><button type="button" data-r="admin" class="${u.role === 'admin' ? 'on' : ''}" onclick="this.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===this))">Адміністратор</button></div></div>
        <div><div class="muted small" style="font-weight:600;margin:0 0 6px 2px">Код входу (якщо працівник змінив телефон)</div><div class="code-box">${esc(u.login_code.replace(/(.{4})/, '$1-'))}</div></div>
      </div>`, [
      { text: 'Зберегти', cls: 'primary', onClick: async (close, el) => {
        try {
          await api('/api/admin/users/' + u.id, {
            first_name: el.querySelector('#sFirst').value, last_name: el.querySelector('#sLast').value, title: el.querySelector('#sTitle').value,
            zones: [...el.querySelectorAll('#sZones .chip.on')].map(c => +c.dataset.z), role: el.querySelector('#sRole .on').dataset.r,
          });
          toast('Збережено'); close(); refresh(true); C.loadState();
        } catch (e) { toast(e.message, true); }
      } },
      { text: 'Скинути вхід (новий код, вихід з усіх пристроїв)', cls: 'soft', onClick: async close => {
        try { await api('/api/admin/users/' + u.id, { reset_login: true }); toast('Новий код створено'); close(); refresh(true); } catch (e) { toast(e.message, true); }
      } },
      ...(me ? [] : [{ text: u.active ? 'Вимкнути доступ (звільнився)' : 'Повернути доступ', cls: u.active ? 'danger' : 'soft', onClick: async close => {
        try { await api('/api/admin/users/' + u.id, { active: !u.active }); toast('Готово'); close(); refresh(true); C.loadState(); } catch (e) { toast(e.message, true); }
      } }]),
      { text: 'Закрити', cls: 'ghost' },
    ]);
  }

  async function zoneEdit(id) {
    const z = id ? O.zones.find(x => x.id === id) : null;
    await sheet(`<h3>${z ? 'Зона' : 'Нова зона'}</h3><p>Напр.: «Смартфони», «Вітрина біля входу», «Кавомашини».</p><input type="text" id="zName" value="${esc(z?.name || '')}" maxlength="50" placeholder="Назва зони">`, [
      { text: 'Зберегти', cls: 'primary', onClick: async (close, el) => {
        try { await api('/api/admin/zones', z ? { op: 'rename', id: z.id, name: el.querySelector('#zName').value } : { op: 'add', name: el.querySelector('#zName').value }); close(); refresh(true); C.loadState(); }
        catch (e) { toast(e.message, true); }
      } },
      ...(z ? [{ text: 'Видалити зону', cls: 'danger', onClick: async close => {
        if (!confirm(`Видалити зону «${z.name}»? Працівники будуть відкріплені.`)) return;
        try { await api('/api/admin/zones', { op: 'delete', id: z.id }); close(); refresh(true); C.loadState(); } catch (e) { toast(e.message, true); }
      } }] : []),
      { text: 'Скасувати', cls: 'ghost' },
    ]);
  }

  async function showQr(url, title) {
    let svg = '';
    try { svg = await (await fetch('/api/admin/qr?text=' + encodeURIComponent(url))).text(); } catch {}
    sheet(`<h3>${esc(title)}</h3><p>Наведи камеру телефона на код. Можна роздрукувати й повісити в підсобці.</p>
      <div style="background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px;max-width:320px;margin:0 auto">${svg}</div>`,
    [{ text: 'Друкувати', cls: 'soft', onClick: () => { const w = window.open(''); w.document.write(`<title>${esc(title)}</title><div style="font:24px system-ui;text-align:center;margin:40px"><b>COMFY Черга</b><br>${esc(title)}<div style="width:420px;margin:30px auto">${svg}</div></div>`); w.print(); } },
      { text: 'Закрити', cls: 'ghost' }]);
  }

  // ================= ЖУРНАЛ =================
  function logShell() {
    return `<div class="card" style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin-bottom:12px">
      <label class="field" style="flex:1;min-width:180px"><span>Дата</span><input type="date" id="logDay" value="${O.day}" max="${C.S.day}"></label>
      <button class="btn soft" id="logCsv">Завантажити CSV</button></div>
      <div class="list" id="logList"></div>`;
  }
  function logListHtml() { return O.events.map(evHtml).join('') || '<div class="empty">За цей день подій немає</div>'; }
  function bindLog() {
    view.querySelector('#logDay').onchange = e => { logDay = e.target.value === C.S.day ? null : e.target.value; refresh(true); };
    view.querySelector('#logCsv').onclick = () => {
      const rows = [['Час', 'Подія', 'Причина'], ...O.events.slice().reverse().map(e => [hm(e.ts), e.text, e.reason || ''])];
      const csv = '﻿' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `cherga-${O.day}.csv`; a.click();
    };
  }

  // ================= НАЛАШТУВАННЯ =================
  function settingsHtml() {
    const s = O.settings;
    return `<form class="card stack" id="setForm" style="max-width:620px">
      <h3 style="margin:0">Налаштування магазину</h3>
      <label class="field"><span>Назва магазину</span><input type="text" id="stName" value="${esc(s.name)}" maxlength="60"></label>
      <label class="field"><span>Час закриття дня (Київ) — черга обнуляється автоматично</span><input type="time" id="stClose" value="${s.close_time}"></label>
      <div class="row"><label class="field"><span>Ліміт обіду, хв</span><input type="number" id="stLunch" value="${s.lunch_limit}" min="5" max="240"></label>
        <label class="field"><span>Ліміт перекуру, хв</span><input type="number" id="stSmoke" value="${s.smoke_limit}" min="1" max="120"></label></div>
      <label class="field"><span>«Клієнт відмовився» доступно протягом, хв (0 — без обмеження)</span><input type="number" id="stRefuse" value="${s.refusal_window}" min="0" max="60"></label>
      <label class="switch"><div><b>Клієнта бере лише перший</b><div class="muted small">Кнопку «Підійшов до клієнта» бачить тільки перший готовий. Винятки оформлює адміністратор.</div></div><input type="checkbox" id="stStrict" ${s.strict_first ? 'checked' : ''}></label>
      <button class="btn primary block" type="submit">Зберегти</button>
      <div class="muted small">Перевищення лімітів перерв лише підсвічується червоним у тебе й у працівника — автоматично ніхто з черги не виходить.</div>
    </form>`;
  }
  function bindSettings() {
    const f = view.querySelector('#setForm');
    f.onsubmit = async e => {
      e.preventDefault(); const b = f.querySelector('[type=submit]'); b.classList.add('busy');
      try {
        await api('/api/admin/settings', { name: f.querySelector('#stName').value, close_time: f.querySelector('#stClose').value, lunch_limit: f.querySelector('#stLunch').value,
          smoke_limit: f.querySelector('#stSmoke').value, refusal_window: f.querySelector('#stRefuse').value, strict_first: f.querySelector('#stStrict').checked });
        toast('Збережено'); await C.loadState(); refresh(true);
      } catch (err) { toast(err.message, true); } finally { b.classList.remove('busy'); }
    };
  }

  // ================= події =================
  document.addEventListener('click', async e => {
    if (!view || !view.contains(e.target)) return;
    const p = e.target.closest('[data-person]'); if (p) return personMenu(+p.dataset.person);
    const st = e.target.closest('[data-staff]'); if (st) return staffMenu(+st.dataset.staff);
    const gs = e.target.closest('[data-gosub]'); if (gs) { view.querySelector(`#admSeg [data-sub="${gs.dataset.gosub}"]`).click(); return; }
    const cp = e.target.closest('[data-copy]');
    if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); toast('Посилання скопійовано'); } catch { prompt('Скопіюй посилання:', cp.dataset.copy); } return; }
    const qr = e.target.closest('[data-qr]'); if (qr) return showQr(qr.dataset.qr, qr.dataset.qrt);
    const rg = e.target.closest('[data-regen]');
    if (rg) {
      const ok = await sheet('<h3>Створити нове посилання?</h3><p>Старе перестане працювати. Ті, хто вже зареєструвався, залишаться в системі.</p>', [{ text: 'Створити нове', cls: 'primary', value: true }, { text: 'Скасувати', cls: 'ghost' }]);
      if (ok) { try { await api('/api/admin/codes', { which: rg.dataset.regen }); toast('Нове посилання створено'); refresh(true); } catch (err) { toast(err.message, true); } }
      return;
    }
    if (e.target.closest('[data-zone-add]')) return zoneEdit(null);
    const ze = e.target.closest('[data-zone-edit]'); if (ze) return zoneEdit(+ze.dataset.zoneEdit);
    const at = e.target.closest('[data-atask]');
    if (at) {
      try { await api(`/api/admin/tasks/${at.dataset.id}/${at.dataset.atask}`, {}); toast(at.dataset.atask === 'cancel' ? 'Завдання скасовано' : 'Повернуто в роботу'); refresh(true); C.loadState(); }
      catch (err) { toast(err.message, true); }
      return;
    }
    const a = e.target.closest('[data-adm]');
    if (a?.dataset.adm === 'close') {
      const ok = await sheet('<h3>Закрити зміну зараз?</h3><p>Черга стане порожньою, незавершені консультації закриються. Історія збережеться. Сьогодні ще можна буде відкрити зміну знову.</p>',
        [{ text: 'Закрити зміну', cls: 'danger-solid', value: true }, { text: 'Скасувати', cls: 'ghost' }]);
      if (ok) { try { await api('/api/admin/act', { action: 'close_day', rid: rid() }); toast('Зміну закрито'); await C.loadState(); refresh(true); } catch (err) { toast(err.message, true); } }
    }
    if (a?.dataset.adm === 'reopen') {
      try { await api('/api/admin/act', { action: 'reopen_day', rid: rid() }); toast('Зміну відкрито'); await C.loadState(); refresh(true); } catch (err) { toast(err.message, true); }
    }
  });

  window.Admin = { mount, refresh: () => refresh(false), tick() {} };
})();
