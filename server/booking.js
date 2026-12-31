class HttpError extends Error {
  constructor(status, payload) {
    super(typeof payload === 'string' ? payload : payload.error);
    this.status = status;
    this.payload = typeof payload === 'string' ? { error: payload } : payload;
  }
}

const isDate = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));

const nextDay = (iso) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

const maxS = (a, b) => (a > b ? a : b);
const minS = (a, b) => (a < b ? a : b);

function validateDates(start, end) {
  if (!isDate(start) || !isDate(end)) throw new HttpError(400, 'Некорректные даты (ожидается формат ГГГГ-ММ-ДД)');
  if (end < start) throw new HttpError(400, 'Дата окончания раньше даты начала');
}

async function assertAvailable(conn, { equipment_id, start_date, end_date, excludeId = null }) {
  const [[eq]] = await conn.query('SELECT * FROM equipment WHERE id = ? FOR UPDATE', [equipment_id]);
  if (!eq) throw new HttpError(404, 'Оборудование не найдено');

  const [rows] = await conn.query(
    `SELECT r.*, e.full_name AS employee_name, eq.name AS equipment_name
       FROM requests r
       JOIN employees e  ON e.id  = r.employee_id
       JOIN equipment eq ON eq.id = r.equipment_id
      WHERE r.equipment_id = ? AND r.start_date <= ? AND r.end_date >= ?
        ${excludeId ? 'AND r.id <> ?' : ''}
      ORDER BY r.start_date`,
    excludeId ? [equipment_id, end_date, start_date, excludeId] : [equipment_id, end_date, start_date]
  );

  const events = [];
  for (const r of rows) {
    events.push([maxS(r.start_date, start_date), 1, r.id]);
    events.push([nextDay(minS(r.end_date, end_date)), -1, r.id]);
  }
  // При одинаковой дате сначала освобождения (-1), потом занятия (+1):
  // заявка, закончившаяся вчера, не конфликтует с начинающейся сегодня.
  events.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1));

  const active = new Set();
  const bad = new Set();
  for (const [, delta, id] of events) {
    delta > 0 ? active.add(id) : active.delete(id);
    if (active.size + 1 > eq.quantity) active.forEach((x) => bad.add(x));
  }

  if (bad.size) {
    const conflicts = rows.filter((r) => bad.has(r.id)).map((r) => ({
      id: r.id, employee_name: r.employee_name, equipment_name: r.equipment_name,
      start_date: r.start_date, end_date: r.end_date,
    }));
    throw new HttpError(409, {
      error: `Оборудование «${eq.name}» полностью занято (${eq.quantity} шт.) в выбранный период. Операция невозможна: даты пересекаются с уже существующими заявками.`,
      conflicts,
    });
  }
  return eq;
}

async function nextId(conn, table, prefix) {
  const [[{ n }]] = await conn.query(
    `SELECT COALESCE(MAX(CAST(SUBSTRING(id, ${prefix.length + 1}) AS UNSIGNED)), 0) + 1 AS n
       FROM ${table} WHERE id LIKE ?`,
    [prefix + '%']
  );
  return prefix + String(n).padStart(3, '0');
}

module.exports = { HttpError, isDate, nextDay, validateDates, assertAvailable, nextId };