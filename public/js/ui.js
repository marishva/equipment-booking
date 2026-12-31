
window.UI = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const icon = (n, c = '') => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"></use></svg>`;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmtRU = (iso) => String(iso || '').split('-').reverse().join('.');

  function toast(type, { title = '', message = '', action = null, duration = 4500 } = {}) {
    const root = document.getElementById('toast-root');
    while (root.children.length >= 6) root.firstChild.remove();

    const el = document.createElement('div');
    el.className = `toast t-${type}`;
    el.style.setProperty('--ttl', duration + 'ms');
    const ic = { success: 'check', warning: 'warn', error: 'warn', info: 'info' }[type] || 'info';
    el.innerHTML = `
      <span class="t-ic">${icon(ic)}</span>
      <div class="t-body"><b>${esc(title)}</b>
        ${message ? `<div class="t-msg">${message}</div>` : ''}
        ${action ? `<button class="t-act">${icon('undo')} ${esc(action.label)}</button>` : ''}
      </div>
      <button class="t-x" aria-label="Закрыть">${icon('x')}</button>
      <i class="t-bar"></i>`;
    root.appendChild(el);

    let gone = false;
    const dismiss = () => {
      if (gone) return;
      gone = true;
      el.classList.add('out');
      setTimeout(() => el.remove(), reduce ? 0 : 220);
    };
    el.querySelector('.t-x').addEventListener('click', dismiss);
    if (action) el.querySelector('.t-act').addEventListener('click', () => { dismiss(); action.onClick(); });
    // Полоска прогресса = таймер жизни; наведение курсора ставит её на паузу
    if (reduce) setTimeout(dismiss, duration);
    else el.querySelector('.t-bar').addEventListener('animationend', dismiss);
    return dismiss;
  }

  function modal({ title, body, footer, danger = false }) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-scrim';
    wrap.innerHTML = `
      <div class="modal ${danger ? 'm-danger' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header><h3>${danger ? icon('warn') : ''} ${esc(title)}</h3>
          <button class="t-x" data-close aria-label="Закрыть">${icon('x')}</button></header>
        <div class="m-body">${body}</div>
        <footer>${footer}</footer>
      </div>`;
    document.getElementById('modal-root').appendChild(wrap);
    document.body.classList.add('locked');

    const dlg = wrap.querySelector('.modal');
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() {
      wrap.classList.add('out');
      document.body.classList.remove('locked');
      document.removeEventListener('keydown', onKey);
      setTimeout(() => wrap.remove(), reduce ? 0 : 170);
    }
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    requestAnimationFrame(() => wrap.classList.add('in'));
    const first = dlg.querySelector('[autofocus]') || dlg.querySelector('input,select,button');
    setTimeout(() => first?.focus(), 60);

    const alertBox = dlg.querySelector('.modal-alert');
    function alert(err) {
      const isConflict = err?.status === 409;
      const conflicts = err?.payload?.conflicts || [];
      if (alertBox) {
        alertBox.hidden = false;
        alertBox.className = 'modal-alert ' + (isConflict ? 'a-warn' : 'a-error');
        alertBox.innerHTML = `
          <div class="a-head">${icon('warn')}<b>${isConflict ? 'Операция невозможна' : 'Ошибка'}</b></div>
          <p>${esc(err?.message || 'Не удалось выполнить операцию')}</p>
          ${conflicts.length ? `<ul>${conflicts.map((c) =>
            `<li><span class="mono">${esc(c.id)}</span> — ${esc(c.employee_name)}, «${esc(c.equipment_name)}»: ${fmtRU(c.start_date)} – ${fmtRU(c.end_date)}</li>`).join('')}</ul>` : ''}`;
      }
      dlg.classList.remove('shake'); void dlg.offsetWidth; dlg.classList.add('shake');
      if (isConflict) toast('warning', { title: 'Операция невозможна', message: esc(err.message), duration: 7000 });
    }
    return { root: wrap, dialog: dlg, close, alert };
  }

  function pending(btn, on) {
    if (!btn) return;
    btn.disabled = !!on;
    btn.classList.toggle('loading', !!on);
  }

  return { esc, icon, toast, modal, pending };
})();