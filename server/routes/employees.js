const router = require('express').Router();
const pool = require('../db');
const { HttpError, assertAvailable, nextId } = require('../booking');
const ah = (fn) => (req, res, next) => fn(req, res, next).catch(next);

function cleanName(v) {
  const s = String(v ?? '').trim().replace(/\s+/g, ' ');
  if (s.length < 3 || s.length > 150) throw new HttpError(400, 'ФИО должно содержать от 3 до 150 символов');
  return s;
}

router.get('/', ah(async (req, res) => {
  const [rows] = await pool.query(`
    SELECT e.id, e.full_name,
      (SELECT COUNT(*) FROM requests r WHERE r.employee_id = e.id) AS request_count,
      (SELECT COUNT(*) FROM requests r WHERE r.employee_id = e.id
        AND CURDATE() BETWEEN r.start_date AND r.end_date) AS active_count
    FROM employees e
    ORDER BY e.full_name`);
  res.json(rows);
}));

router.post('/', ah(async (req, res) => {
  const full_name = cleanName(req.body.full_name);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const id = await nextId(conn, 'employees', 'EMP-');
    await conn.query('INSERT INTO employees (id, full_name) VALUES (?, ?)', [id, full_name]);
    await conn.commit();
    res.status(201).json({ id, full_name, request_count: 0, active_count: 0 });
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

router.post('/restore', ah(async (req, res) => {
  const { employee, requests = [] } = req.body || {};
  if (!employee?.id || !employee?.full_name) throw new HttpError(400, 'Некорректные данные для восстановления');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [dup] = await conn.query('SELECT id FROM employees WHERE id = ?', [employee.id]);
    if (dup.length) throw new HttpError(409, 'Сотрудник с таким ID уже существует');
    await conn.query('INSERT INTO employees (id, full_name) VALUES (?, ?)', [employee.id, employee.full_name]);
    for (const r of requests) {
      await assertAvailable(conn, { equipment_id: r.equipment_id, start_date: r.start_date, end_date: r.end_date });
      await conn.query(
        'INSERT INTO requests (id, employee_id, equipment_id, start_date, end_date) VALUES (?, ?, ?, ?, ?)',
        [r.id, employee.id, r.equipment_id, r.start_date, r.end_date]
      );
    }
    await conn.commit();
    res.status(201).json({ ok: true });
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

router.put('/:id', ah(async (req, res) => {
  const full_name = cleanName(req.body.full_name);
  const [r] = await pool.query('UPDATE employees SET full_name = ? WHERE id = ?', [full_name, req.params.id]);
  if (!r.affectedRows) throw new HttpError(404, 'Сотрудник не найден');
  res.json({ id: req.params.id, full_name });
}));


router.delete('/:id', ah(async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[employee]] = await conn.query('SELECT * FROM employees WHERE id = ?', [req.params.id]);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден');
    const [requests] = await conn.query('SELECT * FROM requests WHERE employee_id = ? ORDER BY start_date', [req.params.id]);
    await conn.query('DELETE FROM employees WHERE id = ?', [req.params.id]);
    await conn.commit();
    res.json({ employee, requests });
  } catch (e) { await conn.rollback(); throw e; }
  finally { conn.release(); }
}));

module.exports = router;