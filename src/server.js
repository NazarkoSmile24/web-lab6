require('dotenv').config();

const express = require('express');
const pgPromise = require('pg-promise');

const app = express();
const port = Number(process.env.PORT || 8080);

const pgp = pgPromise();
const db = pgp({
  host: process.env.POSTGRES_HOST,
  port: Number(process.env.POSTGRES_PORT || 5432),
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  connectionTimeoutMillis: 3000
});

app.get('/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  try {
    await db.one('SELECT 1 AS ok');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Помилка підключення до PostgreSQL:', error.message);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Сервер запущено на порту ${port}`);
});
