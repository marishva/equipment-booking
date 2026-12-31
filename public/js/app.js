
'use strict';

const $  = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = UI.esc;

const EQ_COLORS = ['#57F0A8', '#4CC3FF', '#FFB224', '#F06DF7', '#8F7CFF', '#FF8A5C', '#3EDCD2', '#E8E45C'];

const pad = (n) => String(n).padStart(2, '0');
function todayISO() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const toUTC   = (iso) => Date.parse(iso + 'T00:00:00Z');
const addDays = (iso, n) => { const d = new Date(toUTC(iso)); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
const fmtD    = (iso) => new Date(toUTC(iso)).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const fmtFull = (iso) => new Date(toUTC(iso)).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

const statusOf = (r) => { const t = todayISO(); return r.end_date < t ? 'done' : r.start_date > t ? 'planned' : 'active'; };
const STATUS = {
  active:  { label: 'Активна',        cls: 'b-active'  },
  planned: { label: 'Запланирована',  cls: 'b-planned' },
  done:    { label: 'Завершена',      cls: 'b-done'    },
};
const eqColor  = (id) => { const i = state.equipment.findIndex((e) => e.id === id); return EQ_COLORS[(i < 0 ? 0 : i) % EQ_COLORS.length]; };
const surname  = (full) => full.trim().split(/\s+/)[0];
const initials = (full) => full.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const emptyBox = (ic, title, text) => `<div class="empty">${UI.icon(ic, 'empty-ic')}<h3>${title}</h3><p>${text}</p></div>`;

const state = {
  employees: [], equipment: [], requests: [],
  selectedId: null, empSearch: '',
  journal: { q: '', equipment: 'all', status: 'all', sort: 'date-asc' },
  tl: { days: 28, offset: 0 },
};

function savePrefs() {
  try { localStorage.setItem('qa-desk', JSON.stringify({ selectedId: state.selectedId, journal: state.journal, tlDays: state.tl.days })); } catch {}
}
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem('qa-desk') || '{}');
    if (p.journal) Object.assign(state.journal, p.journal);
    if ([14, 28, 56].includes(p.tlDays)) state.tl.days = p.tlDays;
    state.selectedId = p.selectedId || null;
  } catch {}
}

let loading = false, queued = false;
async function loadAll() {
  if (loading) { queued = true; return; }
  loading = true;
  do {
    queued = false;
    try {
      const [emps, eqs, reqs] = await Promise.all([API.employees(), API.equipment(), API.requests()]);
      state.employees = emps; state.equipment = eqs; state.requests = reqs;
      if (!state.employees.some((e) => e.id === state.selectedId)) state.selectedId = state.employees[0]?.id ?? null;
      $('#connection-error').hidden = true;
      document.body.classList.add('ready');
      renderAll();
    } catch (err) {
      $('#connection-error').hidden = false;
      $('#conn-msg').textContent = err.message;
      UI.toast('error', { title: 'Нет связи с сервером', message: esc(err.message) });
    }
  } while (queued);
  loading = false;
}

function renderAll() {
  syncEquipmentOptions();
  renderStats(); renderEmployees(); renderDetail();
  renderTimeline(); renderEquipment(); renderJournal();
  savePrefs();
}

function setStat(sel, val) {
  const el = $(sel);
  if (el.textContent !== String(val)) {
    el.textContent = val;
    el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  }
}
function renderStats() {
  const totalUnits = state.equipment.reduce((s, e) => s + Number(e.quantity), 0);
  const busyNow = state.equipment.reduce((s, e) => s + Number(e.busy_today), 0);
  setStat('#stat-employees', state.employees.length);
  setStat('#stat-requests', state.requests.length);
  setStat('#stat-active', busyNow);
  setStat('#stat-free', Math.max(0, totalUnits - busyNow));
  $('#free-meter').style.width = (totalUnits ? Math.max(0, (totalUnits - busyNow) / totalUnits * 100) : 0) + '%';
  $('#emp-count').textContent = state.employees.length;
}

function renderEmployees() {
  const q = state.empSearch.trim().toLowerCase();
  const list = state.employees.filter((e) => !q || e.full_name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  $('#employee-list').innerHTML = list.map((e) => {
    const c = EQ_COLORS[state.employees.indexOf(e) % EQ_COLORS.length];
    return `<button class="emp-card${e.id === state.selectedId ? ' selected' : ''}" data-action="select-employee" data-id="${esc(e.id)}">
      <span class="avatar" style="--h:${c}">${esc(initials(e.full_name))}</span>
      <span class="emp-meta"><span class="emp-name">${esc(e.full_name)}</span><span class="emp-id mono">${esc(e.id)}</span></span>
      <span class="emp-counts" title="заявок: ${e.request_count}"><b>${e.request_count}</b>${Number(e.active_count) ? '<i class="dot-live" title="Есть активные заявки"></i>' : ''}</span>
    </button>`;
  }).join('') || `<div class="empty small-empty">${UI.icon('search')}<p>${q ? 'Никто не найден' : 'Список пуст'}</p>${q ? '' : `<button class="btn btn-mini" data-action="add-employee">${UI.icon('plus')}Добавить</button>`}</div>`;
}

function reqRow(r) {
  const st = STATUS[statusOf(r)];
  const days = diffDays(r.start_date, r.end_date) + 1;
  return `<div class="req-row" style="--c:${eqColor(r.equipment_id)}">
    <span class="req-rail"></span>
    <div class="req-main"><span class="req-eq">${esc(r.equipment_name)}</span><span class="req-id mono">${esc(r.id)}</span></div>
    <div class="req-dates">${UI.icon('cal')}${fmtD(r.start_date)} — ${fmtD(r.end_date)}<span class="chip">${days} дн.</span></div>
    <span class="badge ${st.cls}">${st.label}</span>
    <div class="req-actions">
      <button class="ibtn" title="Изменить" data-action="edit-request" data-id="${esc(r.id)}">${UI.icon('edit')}</button>
      <button class="ibtn i-swap" title="Передать другому сотруднику" data-action="transfer-request" data-id="${esc(r.id)}">${UI.icon('swap')}</button>
      <button class="ibtn i-del" title="Удалить" data-action="delete-request" data-id="${esc(r.id)}">${UI.icon('trash')}</button>
    </div>
  </div>`;
}

function renderDetail() {
  const box = $('#employee-detail');
  const emp = state.employees.find((e) => e.id === state.selectedId);
  if (!emp) {
    box.innerHTML = `<div class="empty">${UI.icon('users', 'empty-ic')}<h3>Сотрудник не выбран</h3>
      <p>${state.employees.length ? 'Выбери сотрудника из списка слева.' : 'Добавь первого сотрудника, чтобы начать распределение заявок.'}</p>
      <button class="btn btn-primary" data-action="add-employee">${UI.icon('plus')}Добавить сотрудника</button></div>`;
    return;
  }
  const reqs = state.requests.filter((r) => r.employee_id === emp.id);
  const act = reqs.filter((r) => statusOf(r) === 'active').length;
  const c = EQ_COLORS[state.employees.indexOf(emp) % EQ_COLORS.length];
  box.innerHTML = `
    <div class="detail-head">
      <span class="avatar big" style="--h:${c}">${esc(initials(emp.full_name))}</span>
      <div class="d-title"><h3>${esc(emp.full_name)}</h3>
        <div class="d-sub"><span class="idchip mono">${esc(emp.id)}</span>
          <button class="ibtn" data-action="copy-id" data-id="${esc(emp.id)}" title="Скопировать ID">${UI.icon('copy')}</button>
          <span class="muted small">${reqs.length} заявок · ${act} активных</span></div></div>
      <div class="detail-actions">
        <button class="btn btn-ghost" data-action="edit-employee" data-id="${esc(emp.id)}">${UI.icon('edit')}Изменить</button>
        <button class="btn btn-ghost b-del" data-action="delete-employee" data-id="${esc(emp.id)}">${UI.icon('trash')}Удалить</button>
        <button class="btn btn-primary" data-action="new-request" data-employee="${esc(emp.id)}">${UI.icon('plus')}Заявка</button>
      </div>
    </div>
    ${reqs.length ? `<div class="req-list">${reqs.map(reqRow).join('')}</div>`
      : `<div class="empty">${UI.icon('cal', 'empty-ic')}<h3>Заявок пока нет</h3><p>Создай первую заявку на оборудование для этого сотрудника.</p>
         <button class="btn btn-primary" data-action="new-request" data-employee="${esc(emp.id)}">${UI.icon('plus')}Создать заявку</button></div>`}`;
}

function renderTimeline() {
  const days = state.tl.days, t = todayISO();
  const start = addDays(t, -7 + state.tl.offset), end = addDays(start, days - 1);
  $('#tl-range').textContent = `${fmtFull(start)} — ${fmtFull(end)}`;
  $('#tl-legend').innerHTML = state.equipment.map((eq) =>
    `<button class="lg-item" style="--c:${eqColor(eq.id)}" data-action="filter-equipment" data-id="${esc(eq.id)}"><i></i>${esc(eq.name)}</button>`).join('');

  const dayCells = [], bgCells = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(start, i), dt = new Date(toUTC(d));
    const we = [0, 6].includes(dt.getUTCDay()), today = d === t;
    const wd = dt.toLocaleDateString('ru-RU', { weekday: 'short', timeZone: 'UTC' });
    dayCells.push(`<div class="tl-day${we ? ' we' : ''}${today ? ' today' : ''}"><b>${dt.getUTCDate()}</b><i>${wd}</i></div>`);
    bgCells.push(`<div class="tl-cell${we ? ' we' : ''}${today ? ' today' : ''}"></div>`);
  }
  const nowIdx = diffDays(start, t);
  const nowLine = (nowIdx >= 0 && nowIdx < days) ? `<div class="tl-now" style="left:${((nowIdx + 0.5) / days * 100).toFixed(3)}%"></div>` : '';

  let anyBars = false;
  const rows = state.equipment.map((eq) => {
    const list = state.requests.filter((r) => r.equipment_id === eq.id && r.start_date <= end && r.end_date >= start);
    const lanes = []; const bars = [];
    for (const r of list) {
      const s = r.start_date < start ? start : r.start_date;
      const e = r.end_date > end ? end : r.end_date;
      const si = diffDays(start, s), ei = diffDays(start, e);
      let li = lanes.findIndex((lastEnd) => lastEnd < si);
      if (li === -1) { li = lanes.length; lanes.push(ei); } else lanes[li] = ei;
      anyBars = true;
      bars.push(`<button class="tl-bar" style="--c:${eqColor(eq.id)};left:${(si / days * 100).toFixed(3)}%;width:${((ei - si + 1) / days * 100).toFixed(3)}%;top:${li * 24 + 5}px"
        data-action="edit-request" data-id="${esc(r.id)}"
        title="${esc(r.id)} · ${esc(r.employee_name)} · ${fmtFull(r.start_date)} — ${fmtFull(r.end_date)}">${esc(surname(r.employee_name))}</button>`);
    }
    const h = Math.max(lanes.length, 1) * 24 + 10;
    return `<div class="tl-row">
      <div class="tl-label"><i style="--c:${eqColor(eq.id)}"></i><span>${esc(eq.name)}</span><em class="mono">×${eq.quantity}</em></div>
      <div class="tl-track" style="height:${h}px"><div class="tl-bg" style="grid-template-columns:repeat(${days},1fr)">${bgCells.join('')}</div>${nowLine}${bars.join('')}</div>
    </div>`;
  }).join('');

  $('#timeline').innerHTML = `<div class="tl-inner" style="min-width:${210 + days * 30}px">
    <div class="tl-head"><div class="tl-corner">Оборудование</div><div class="tl-days" style="grid-template-columns:repeat(${days},1fr)">${dayCells.join('')}</div></div>
    ${rows}${anyBars ? '' : '<div class="tl-note">В этом окне бронирований нет — создай заявку или сдвинь период стрелками.</div>'}</div>`;
}

function renderEquipment() {
  $('#equipment-grid').innerHTML = state.equipment.map((eq) => {
    const qty = Number(eq.quantity);
    const busy = Math.min(Number(eq.busy_today) || 0, qty);
    const free = qty - busy;
    const pct = Math.round(busy / qty * 100);
    const mCls = pct >= 100 ? 'm-red' : pct >= 50 ? 'm-amber' : 'm-green';
    return `<article class="eq-card" style="--c:${eqColor(eq.id)}" data-action="filter-equipment" data-id="${esc(eq.id)}" title="Нажми, чтобы отфильтровать журнал">
      <header><i class="eq-dot"></i><h4>${esc(eq.name)}</h4><span class="chip mono">×${qty}</span></header>
      <div class="eq-meter"><i class="${mCls}" style="width:${pct}%"></i></div>
      <p class="eq-status${free === 0 ? ' full' : ''}">${free === 0 ? 'Полностью занято сейчас' : `Свободно сейчас: ${free} из ${qty}`}</p>
      <footer><span class="muted small">Всего заявок: ${eq.total_requests}</span>
        <button class="btn btn-mini" data-action="new-request" data-equipment="${esc(eq.id)}">${UI.icon('plus')}Заявка</button></footer>
    </article>`;
  }).join('') || emptyBox('box', 'Парк оборудования пуст', 'Заполни таблицу equipment в базе данных (database/init.sql).');
}

function syncEquipmentOptions() {
  const sel = $('#journal-equipment');
  sel.innerHTML = '<option value="all">Всё оборудование</option>' +
    state.equipment.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
  sel.value = state.equipment.some((e) => e.id === state.journal.equipment) ? state.journal.equipment : 'all';
  state.journal.equipment = sel.value;
}

function renderJournal() {
  const f = state.journal, q = f.q.trim().toLowerCase();
  const rows = state.requests.filter((r) =>
    (f.equipment === 'all' || r.equipment_id === f.equipment) &&
    (f.status === 'all' || statusOf(r) === f.status) &&
    (!q || `${r.id} ${r.employee_id} ${r.employee_name} ${r.equipment_name}`.toLowerCase().includes(q)));
  const sorters = {
    'date-asc':  (a, b) => a.start_date < b.start_date ? -1 : a.start_date > b.start_date ? 1 : (a.id < b.id ? -1 : 1),
    'date-desc': (a, b) => -sorters['date-asc'](a, b),
    'name':      (a, b) => a.employee_name.localeCompare(b.employee_name, 'ru'),
    'duration':  (a, b) => diffDays(b.start_date, b.end_date) - diffDays(a.start_date, a.end_date),
  };
  rows.sort(sorters[f.sort] || sorters['date-asc']);
  $('#journal-count').textContent = `${rows.length} из ${state.requests.length}`;
  $('#journal-body').innerHTML = rows.map((r) => {
    const st = STATUS[statusOf(r)];
    const days = diffDays(r.start_date, r.end_date) + 1;
    return `<tr>
      <td><span class="idchip mono">${esc(r.id)}</span></td>
      <td><div class="j-name">${esc(r.employee_name)}</div><div class="j-sub mono">${esc(r.employee_id)}</div></td>
      <td><span class="j-eq"><i style="--c:${eqColor(r.equipment_id)}"></i>${esc(r.equipment_name)}</span></td>
      <td class="mono">${fmtFull(r.start_date)}</td><td class="mono">${fmtFull(r.end_date)}</td>
      <td><span class="chip">${days}</span></td>
      <td><span class="badge ${st.cls}">${st.label}</span></td>
      <td><div class="req-actions">
        <button class="ibtn" title="Изменить" data-action="edit-request" data-id="${esc(r.id)}">${UI.icon('edit')}</button>
        <button class="ibtn i-swap" title="Передать" data-action="transfer-request" data-id="${esc(r.id)}">${UI.icon('swap')}</button>
        <button class="ibtn i-del" title="Удалить" data-action="delete-request" data-id="${esc(r.id)}">${UI.icon('trash')}</button>
      </div></td></tr>`;
  }).join('');
  $('#journal-empty').hidden = rows.length > 0;
}

function openEmployeeModal(emp = null) {
  const m = UI.modal({
    title: emp ? 'Редактирование сотрудника' : 'Новый сотрудник',
    body: `<form id="emp-form" class="form">
      <label class="field"><span>ФИО сотрудника</span>
        <input name="full_name" required minlength="3" maxlength="150" value="${esc(emp?.full_name || '')}" placeholder="Иванов Иван Иванович" autofocus></label>
      <div class="id-note">${UI.icon('info')}${emp
        ? `ID <b class="mono">${esc(emp.id)}</b> — нередактируемый атрибут`
        : 'ID будет присвоен автоматически (формат EMP-XXX)'}</div>
      <div class="modal-alert" hidden></div></form>`,
    footer: `<button class="btn btn-ghost" data-close>Отмена</button>
      <button class="btn btn-primary" type="submit" form="emp-form">${emp ? 'Сохранить' : 'Добавить'}</button>`,
  });
  m.root.querySelector('#emp-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = m.root.querySelector('[type=submit]');
    const full_name = new FormData(ev.target).get('full_name');
    UI.pending(btn, true);
    try {
      if (emp) {
        await API.updateEmployee(emp.id, { full_name });
        UI.toast('success', { title: 'Сотрудник обновлён', message: esc(full_name) });
      } else {
        const created = await API.createEmployee({ full_name });
        state.selectedId = created.id;
        UI.toast('success', { title: 'Сотрудник добавлен', message: `${esc(created.full_name)} · <span class="mono">${esc(created.id)}</span>` });
      }
      m.close(); await loadAll();
    } catch (err) { m.alert(err); }
    finally { UI.pending(btn, false); }
  });
}

function openRequestModal(req = null, preset = {}) {
  if (!state.employees.length) { UI.toast('warning', { title: 'Сначала добавьте сотрудника', message: 'Заявка создаётся для сотрудника из списка.' }); return; }
  if (!state.equipment.length) { UI.toast('warning', { title: 'Парк оборудования пуст', message: 'Заполни таблицу equipment в базе данных.' }); return; }
  const empId = req?.employee_id || preset.employee_id || state.selectedId || state.employees[0].id;
  const eqId  = req?.equipment_id || preset.equipment_id || state.equipment[0].id;
  const s = req?.start_date || todayISO();
  const e = req?.end_date || addDays(todayISO(), 3);
  const m = UI.modal({
    title: req ? `Заявка ${req.id}` : 'Новая заявка',
    body: `<form id="req-form" class="form">
      ${req ? `<div class="id-note">${UI.icon('info')}ID <b class="mono">${esc(req.id)}</b> — нередактируемый атрибут</div>` : ''}
      <label class="field"><span>Сотрудник</span><select name="employee_id" autofocus>
        ${state.employees.map((x) => `<option value="${esc(x.id)}"${x.id === empId ? ' selected' : ''}>${esc(x.full_name)} · ${esc(x.id)}</option>`).join('')}</select></label>
      <label class="field"><span>Оборудование</span><select name="equipment_id">
        ${state.equipment.map((x) => `<option value="${esc(x.id)}"${x.id === eqId ? ' selected' : ''}>${esc(x.name)} · всего ${x.quantity} шт.</option>`).join('')}</select></label>
      <div class="row2">
        <label class="field"><span>Начало бронирования</span><input type="date" name="start_date" value="${s}" required></label>
        <label class="field"><span>Окончание</span><input type="date" name="end_date" value="${e}" min="${s}" required></label>
      </div>
      <div class="modal-alert" hidden></div></form>`,
    footer: `<button class="btn btn-ghost" data-close>Отмена</button>
      <button class="btn btn-primary" type="submit" form="req-form">${req ? 'Сохранить изменения' : 'Создать заявку'}</button>`,
  });
  const form = m.root.querySelector('#req-form');
  const si = form.querySelector('[name=start_date]'), ei = form.querySelector('[name=end_date]');
  si.addEventListener('change', () => { ei.min = si.value; if (ei.value < si.value) ei.value = si.value; });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fd = new FormData(form);
    const body = { employee_id: fd.get('employee_id'), equipment_id: fd.get('equipment_id'), start_date: fd.get('start_date'), end_date: fd.get('end_date') };
    if (body.end_date < body.start_date) { m.alert({ status: 400, message: 'Дата окончания раньше даты начала.' }); return; }
    const btn = m.root.querySelector('[type=submit]');
    UI.pending(btn, true);
    try {
      if (req) {
        await API.updateRequest(req.id, body);
        UI.toast('success', { title: 'Заявка обновлена', message: `<span class="mono">${esc(req.id)}</span> · ${fmtD(body.start_date)} — ${fmtD(body.end_date)}` });
      } else {
        const created = await API.createRequest(body);
        state.selectedId = body.employee_id;
        UI.toast('success', { title: 'Заявка создана', message: `<span class="mono">${esc(created.id)}</span> · ${esc(created.equipment_name)} · ${fmtD(created.start_date)} — ${fmtD(created.end_date)}` });
      }
      m.close(); await loadAll();
    } catch (err) { m.alert(err); } 
    finally { UI.pending(btn, false); }
  });
}

function openTransferModal(id) {
  const r = state.requests.find((x) => x.id === id);
  if (!r) return;
  const others = state.employees.filter((x) => x.id !== r.employee_id);
  if (!others.length) { UI.toast('warning', { title: 'Некому передать', message: 'В списке нет других сотрудников — сначала добавь сотрудника.' }); return; }
  const m = UI.modal({
    title: `Передача заявки ${r.id}`,
    body: `<div class="t-summary" style="--c:${eqColor(r.equipment_id)}"><i></i><div>
        <b>${esc(r.equipment_name)}</b><span class="mono">${fmtFull(r.start_date)} — ${fmtFull(r.end_date)}</span>
        <span class="muted small">Сейчас у: ${esc(r.employee_name)}</span></div></div>
      <form id="tr-form" class="form">
        <label class="field"><span>Передать сотруднику</span><select name="target" autofocus>
          ${others.map((x) => `<option value="${esc(x.id)}">${esc(x.full_name)} · ${esc(x.id)}</option>`).join('')}</select></label>
        <div class="id-note">${UI.icon('info')}Оборудование и даты не меняются — заявка полностью перейдёт выбранному сотруднику.</div>
        <div class="modal-alert" hidden></div></form>`,
    footer: `<button class="btn btn-ghost" data-close>Отмена</button>
      <button class="btn btn-primary" type="submit" form="tr-form">${UI.icon('swap')}Передать</button>`,
  });
  m.root.querySelector('#tr-form').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const target = new FormData(ev.target).get('target');
    const btn = m.root.querySelector('[type=submit]');
    UI.pending(btn, true);
    try {
      const updated = await API.updateRequest(id, { employee_id: target });
      m.close();
      UI.toast('success', { title: 'Заявка передана', message: `<span class="mono">${esc(id)}</span>: ${esc(r.employee_name)} → <b>${esc(updated.employee_name)}</b>` });
      await loadAll();
    } catch (err) { m.alert(err); }
    finally { UI.pending(btn, false); }
  });
}

function confirmDeleteEmployee(id) {
  const emp = state.employees.find((e) => e.id === id);
  if (!emp) return;
  const cnt = state.requests.filter((r) => r.employee_id === id).length;
  const m = UI.modal({
    danger: true, title: 'Удалить сотрудника?',
    body: `<p class="confirm-text"><b>${esc(emp.full_name)}</b> <span class="mono muted">(${esc(emp.id)})</span> будет удалён из списка.</p>
      ${cnt ? `<div class="modal-alert a-warn"><div class="a-head">${UI.icon('warn')}<b>Внимание</b></div>
        <p>Вместе с сотрудником удалятся его заявки: <b>${cnt} шт.</b> Сразу после удаления действие можно отменить кнопкой «Вернуть».</p></div>`
        : '<p class="muted small" style="margin-top:8px">Заявок у сотрудника нет.</p>'}`,
    footer: `<button class="btn btn-ghost" data-close>Отмена</button>
      <button class="btn btn-danger js-confirm">${UI.icon('trash')}Удалить</button>`,
  });
  m.root.querySelector('.js-confirm').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    UI.pending(btn, true);
    try {
      const snap = await API.deleteEmployee(id);
      m.close();
      state.employees = state.employees.filter((e) => e.id !== id);
      state.requests = state.requests.filter((r) => r.employee_id !== id);
      if (state.selectedId === id) state.selectedId = state.employees[0]?.id ?? null;
      renderAll();
      UI.toast('info', {
        title: 'Сотрудник удалён',
        message: `${esc(snap.employee.full_name)} · удалено заявок: ${snap.requests.length}`,
        duration: 8000, action: { label: 'Вернуть', onClick: () => undoEmployee(snap) },
      });
      loadAll();
    } catch (err) { UI.toast('error', { title: 'Не удалось удалить', message: esc(err.message) }); }
    finally { UI.pending(btn, false); }
  });
}

async function undoEmployee(snap) {
  try {
    await API.restoreEmployee(snap);
    state.selectedId = snap.employee.id;
    UI.toast('success', { title: 'Сотрудник восстановлен', message: `${esc(snap.employee.full_name)} и его заявки (${snap.requests.length}) возвращены.` });
  } catch (err) { UI.toast('warning', { title: 'Восстановление невозможно', message: esc(err.message), duration: 7000 }); }
  loadAll();
}

async function deleteRequest(id) {
  if (!state.requests.some((r) => r.id === id)) return;
  state.requests = state.requests.filter((r) => r.id !== id);
  renderAll();
  try {
    const row = await API.deleteRequest(id);
    UI.toast('info', {
      title: `Заявка ${row.id} удалена`,
      message: `${esc(row.equipment_id)} · ${fmtD(row.start_date)} — ${fmtD(row.end_date)}`,
      duration: 8000, action: { label: 'Вернуть', onClick: () => undoRequest(row) },
    });
  } catch (err) { UI.toast('error', { title: 'Не удалось удалить заявку', message: esc(err.message) }); }
  loadAll();
}

async function undoRequest(row) {
  try {
    await API.restoreRequest(row);
    UI.toast('success', { title: 'Заявка восстановлена', message: `<span class="mono">${esc(row.id)}</span> снова в списке.` });
  } catch (err) { UI.toast('warning', { title: 'Восстановление невозможно', message: esc(err.message), duration: 7000 }); }
  loadAll();
}

async function copyId(id) {
  try {
    await navigator.clipboard.writeText(id);
    UI.toast('info', { title: 'ID скопирован', message: `<span class="mono">${esc(id)}</span>`, duration: 2500 });
  } catch { UI.toast('warning', { title: 'Не удалось скопировать', message: 'Скопируй ID вручную: ' + esc(id) }); }
}

function onAction(e) {
  const t = e.target.closest('[data-action]');
  if (!t) return;
  const { action, id } = t.dataset;
  switch (action) {
    case 'select-employee':  state.selectedId = id; savePrefs(); renderEmployees(); renderDetail(); break;
    case 'add-employee':     openEmployeeModal(); break;
    case 'edit-employee':    openEmployeeModal(state.employees.find((x) => x.id === id)); break;
    case 'delete-employee':  confirmDeleteEmployee(id); break;
    case 'copy-id':          copyId(id); break;
    case 'new-request':      openRequestModal(null, { employee_id: t.dataset.employee, equipment_id: t.dataset.equipment }); break;
    case 'edit-request':     openRequestModal(state.requests.find((x) => x.id === id)); break;
    case 'transfer-request': openTransferModal(id); break;
    case 'delete-request':   deleteRequest(id); break;
    case 'filter-equipment':
      state.journal.equipment = id; $('#journal-equipment').value = id;
      savePrefs(); renderJournal();
      $('#journal-section').scrollIntoView({ behavior: 'smooth' });
      break;
    case 'tl-prev':  state.tl.offset -= 7; renderTimeline(); break;
    case 'tl-next':  state.tl.offset += 7; renderTimeline(); break;
    case 'tl-today': state.tl.offset = 0;  renderTimeline(); break;
    case 'retry':    loadAll(); break;
  }
}

function updClock() {
  const n = new Date();
  $('#today-chip').innerHTML = `${UI.icon('cal')} ${n.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })} · ${pad(n.getHours())}:${pad(n.getMinutes())}`;
}

function init() {
  loadPrefs();
  $('#journal-search').value = state.journal.q;
  $('#journal-status').value = state.journal.status;
  $('#journal-sort').value = state.journal.sort;
  $('#tl-days').value = String(state.tl.days);

  $('#btn-new-request').addEventListener('click', () => openRequestModal());
  $('#btn-add-employee').addEventListener('click', () => openEmployeeModal());
  $('#employee-search').addEventListener('input', (e) => { state.empSearch = e.target.value; renderEmployees(); });
  $('#journal-search').addEventListener('input', (e) => { state.journal.q = e.target.value; renderJournal(); savePrefs(); });
  $('#journal-equipment').addEventListener('change', (e) => { state.journal.equipment = e.target.value; renderJournal(); savePrefs(); });
  $('#journal-status').addEventListener('change', (e) => { state.journal.status = e.target.value; renderJournal(); savePrefs(); });
  $('#journal-sort').addEventListener('change', (e) => { state.journal.sort = e.target.value; renderJournal(); savePrefs(); });
  $('#tl-days').addEventListener('change', (e) => { state.tl.days = Number(e.target.value); renderTimeline(); savePrefs(); });
  document.addEventListener('click', onAction);

  updClock();
  setInterval(updClock, 30000);

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting)
        $$('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id));
    }, { rootMargin: '-35% 0px -55% 0px' });
    ['employees-section', 'timeline-section', 'equipment-section', 'journal-section']
      .forEach((sid) => io.observe(document.getElementById(sid)));
  }

  loadAll();
}
init();