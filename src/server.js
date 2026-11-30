require('dotenv').config();

const express = require('express');
const pgPromise = require('pg-promise');

const fs = require('node:fs');
const path = require('node:path');
const YAML = require('yaml');
const swaggerUi = require('swagger-ui-express');
const createLinksRouter = require('./links');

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

const specPath = path.join(__dirname, '..', 'openapi.yaml');
const apiSpec = YAML.parse(fs.readFileSync(specPath, 'utf8'));

app.use('/docs', swaggerUi.serve, swaggerUi.setup(apiSpec));

app.use('/api/links', createLinksRouter(db));

app.get('/s/:code', async (req, res) => {
  try {
    const row = await db.oneOrNone(
      `UPDATE links
       SET click_count = click_count + 1
       WHERE code = $1
       RETURNING original_url`,
      [req.params.code]
    );

    if (!row) {
      return res.status(404).json({ error: 'Посилання не знайдено' });
    }

    res.set('Cache-Control', 'no-store');
    res.redirect(302, row.original_url);
  } catch (error) {
    console.error('Помилка переходу за посиланням:', error.message);
    res.status(503).json({ error: 'База даних недоступна' });
  }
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
