const router = require('express').Router();
const pool = require('../db');
const { HttpError, validateDates, assertAvailable, nextId } = require('../booking');
const ah = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const VIEW = `
  SELECT r.id, r.employee_id, e.full_name AS employee_name,
         r.equipment_id, eq.name AS equipment_name, r.start_date, r.end_date
  FROM requests r
  JOIN employees e  ON e.id  = r.employee_id
  JOIN equipment eq ON eq.id = r.equipment_id`;

async function viewOf(conn, id) {
  const [[row]] = await conn.query(VIEW + ' WHERE r.id = ?', [id]);
  return row;
}

router.get('/', ah(async (req, res) => {
  const where = [], params = [];
  if (req.query.employee_id)  { where.push('r.employee_id = ?');  params.push(req.query.employee_id); }
  if (req.query.equipment_id) { where.push('r.equipment_id = ?'); params.push(req.query.equipment_id); }
  const sql = VIEW + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY r.start_date ASC, r.id ASC';
  const [rows] = await pool.query(sql, params);
  res.json(rows);
}));

router.post('/', ah(async (req, res) => {
  const { employee_id, equipment_id, start_date, end_date } = req.body || {};
  if (!employee_id || !equipment_id) throw new HttpError(400, 'Укажи сотрудника и оборудование');
  validateDates(start_date, end_date);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[emp]] = await conn.query('SELECT id FROM employees WHERE id = ?', [employee_id]);
    if (!emp) throw new HttpError(404, 'Сотрудник не найден');
    await assertAvailable(conn, { equipment_id, start_date, end_date });
    const id = await nextId(conn, 'requests', 'REQ-');
    await conn.query(
      'INSERT INTO requests (id, employee_id, equipment_id, start_date, end_date) VALUES (?, ?, ?, ?, ?)',
      [id, employee_id, equipment_id, start_date, end_date]
    );
    await conn.commit();
    res.status(201).json(await viewOf(conn, id));
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

router.post('/restore', ah(async (req, res) => {
  const { id, employee_id, equipment_id, start_date, end_date } = req.body || {};
  if (!id || !employee_id || !equipment_id) throw new HttpError(400, 'Некорректные данные для восстановления');
  validateDates(start_date, end_date);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [dup] = await conn.query('SELECT id FROM requests WHERE id = ?', [id]);
    if (dup.length) throw new HttpError(409, 'Заявка с таким ID уже существует');
    const [[emp]] = await conn.query('SELECT id FROM employees WHERE id = ?', [employee_id]);
    if (!emp) throw new HttpError(404, 'Сотрудник не найден — восстановить заявку некому');
    await assertAvailable(conn, { equipment_id, start_date, end_date });
    await conn.query(
      'INSERT INTO requests (id, employee_id, equipment_id, start_date, end_date) VALUES (?, ?, ?, ?, ?)',
      [id, employee_id, equipment_id, start_date, end_date]
    );
    await conn.commit();
    res.status(201).json(await viewOf(conn, id));
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

router.put('/:id', ah(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[cur]] = await conn.query('SELECT * FROM requests WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!cur) throw new HttpError(404, 'Заявка не найдена');
    const b = req.body || {};
    const next = {
      employee_id:  b.employee_id  ?? cur.employee_id,
      equipment_id: b.equipment_id ?? cur.equipment_id,
      start_date:   b.start_date   ?? cur.start_date,
      end_date:     b.end_date     ?? cur.end_date,
    };
    validateDates(next.start_date, next.end_date);
    if (next.employee_id !== cur.employee_id) {
      const [[emp]] = await conn.query('SELECT id FROM employees WHERE id = ?', [next.employee_id]);
      if (!emp) throw new HttpError(404, 'Сотрудник-получатель не найден');
    }
    await assertAvailable(conn, { ...next, excludeId: cur.id });
    await conn.query(
      'UPDATE requests SET employee_id = ?, equipment_id = ?, start_date = ?, end_date = ? WHERE id = ?',
      [next.employee_id, next.equipment_id, next.start_date, next.end_date, cur.id]
    );
    await conn.commit();
    res.json(await viewOf(conn, cur.id));
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

router.delete('/:id', ah(async (req, res) => {
  const [[row]] = await pool.query('SELECT * FROM requests WHERE id = ?', [req.params.id]);
  if (!row) throw new HttpError(404, 'Заявка не найдена');
  await pool.query('DELETE FROM requests WHERE id = ?', [req.params.id]);
  res.json(row);
}));

module.exports = router;