require('dotenv').config();
const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());

app.use(express.static(path.join(__dirname, '..', 'public')));


app.use('/api/employees', require('./routes/employees'));
app.use('/api/equipment', require('./routes/equipment'));
app.use('/api/requests',  require('./routes/requests'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Неизвестный endpoint API' }));

app.use((err, req, res, next) => {
  if (err.status) return res.status(err.status).json(err.payload || { error: err.message });
  console.error(err);
  const hint =
    err.code === 'ER_ACCESS_DENIED_ERROR' ? ' Проверь DB_PASSWORD в файле .env' :
    err.code === 'ECONNREFUSED'           ? ' Проверь, что сервер MySQL запущен (службы Windows → MySQL80)' :
    err.code === 'ER_BAD_DB_ERROR'        ? ' База не найдена — выполни database/init.sql в MySQL Workbench' : '';
  res.status(500).json({ error: 'Ошибка сервера: ' + err.message + hint });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n  ✅ Сервер запущен:  http://localhost:${PORT}`);
  console.log(`  🗄  База данных:    ${process.env.DB_NAME || 'equipment_booking'}\n`);
});