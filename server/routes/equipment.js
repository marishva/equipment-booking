const router = require('express').Router();
const pool = require('../db');
const ah = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.get('/', ah(async (req, res) => {
  const [rows] = await pool.query(`
    SELECT eq.id, eq.name, eq.quantity,
      (SELECT COUNT(*) FROM requests r
        WHERE r.equipment_id = eq.id
          AND CURDATE() BETWEEN r.start_date AND r.end_date) AS busy_today,
      (SELECT COUNT(*) FROM requests r WHERE r.equipment_id = eq.id) AS total_requests
    FROM equipment eq
    ORDER BY eq.id`);
  res.json(rows);
}));

module.exports = router;