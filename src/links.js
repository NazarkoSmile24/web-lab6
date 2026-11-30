const express = require('express');
const { randomBytes } = require('node:crypto');

const codePattern = /^[A-Za-z0-9_-]{1,32}$/;

function isValidUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^/?#\s]/.test(value)) {
    return false;
  }

  return !/\s/.test(value) && URL.canParse(value);
}

function createLinksRouter(db) {
  const router = express.Router();

  router.post('/', express.json(), async (req, res) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Потрібен Content-Type: application/json' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ error: 'Тіло запиту має бути JSON-об’єктом' });
    }

    const { originalUrl, alias } = body;

    if (Object.keys(body).some(key => !['originalUrl', 'alias'].includes(key))) {
      return res.status(400).json({ error: 'Дозволені лише поля originalUrl та alias' });
    }

    if (!isValidUrl(originalUrl)) {
      return res.status(400).json({ error: 'Вкажи повну адресу з http:// або https://' });
    }

    if (alias !== undefined && (typeof alias !== 'string' || !codePattern.test(alias))) {
      return res.status(400).json({ error: 'Alias має містити 1–32 символи: A–Z, a–z, 0–9, _ або -' });
    }

    const insertLink = `
      INSERT INTO links (code, original_url)
      VALUES ($1, $2)
      ON CONFLICT (code) DO NOTHING
      RETURNING code, original_url, created_at, click_count
    `;

    let row;
    do {
      const code = alias ?? randomBytes(4).toString('hex').slice(0, 6);
      row = await db.oneOrNone(insertLink, [code, originalUrl]);

      if (!row && alias !== undefined) {
        return res.status(409).json({ error: 'Цей alias уже зайнятий' });
      }
    } while (!row);

    return res.status(201)
      .location(`/api/links/${row.code}`)
      .json(formatLink(req, row));
  });

  // express.json() передає помилку сюди, якщо клієнт надіслав пошкоджений JSON.
  // Перетворює рядок PostgreSQL на об’єкт із полями зі специфікації.
  function formatLink(req, row) {
    return {
      code: row.code,
      originalUrl: row.original_url,
      shortUrl: `${req.protocol}://${req.get('host')}/s/${row.code}`,
      createdAt: row.created_at,
      clickCount: Number(row.click_count)
    };
  }

  // GET /api/links — список усіх посилань.
  router.get('/', async (req, res) => {
    const rows = await db.any(`
      SELECT code, original_url, created_at, click_count
      FROM links
      ORDER BY created_at DESC, code
    `);

    res.json(rows.map(row => formatLink(req, row)));
  });

  // GET /api/links/:code — інформація про одне посилання.
  router.get('/:code', async (req, res) => {
    const row = await db.oneOrNone(
      'SELECT * FROM links WHERE code = $1',
      [req.params.code]
    );

    if (!row) {
      return res.status(404).json({ error: 'Посилання не знайдено' });
    }

    res.json(formatLink(req, row));
  });

  // PATCH /api/links/:code — зміна цільової адреси.
  router.patch('/:code', express.json(), async (req, res) => {
    if (!req.is('application/json')) {
      return res.status(415).json({ error: 'Потрібен Content-Type: application/json' });
    }

    const body = req.body;
    if (!body || Object.keys(body).length !== 1 || !isValidUrl(body.originalUrl)) {
      return res.status(400).json({
        error: 'Передай лише поле originalUrl із повною HTTP- або HTTPS-адресою'
      });
    }

    const row = await db.oneOrNone(
      `UPDATE links
       SET original_url = $1
       WHERE code = $2
       RETURNING code, original_url, created_at, click_count`,
      [body.originalUrl, req.params.code]
    );

    if (!row) {
      return res.status(404).json({ error: 'Посилання не знайдено' });
    }

    res.json(formatLink(req, row));
  });

  // DELETE /api/links/:code — видалення посилання.
  router.delete('/:code', async (req, res) => {
    const result = await db.result(
      'DELETE FROM links WHERE code = $1',
      [req.params.code]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Посилання не знайдено' });
    }

    res.status(204).end();
  });

  router.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Некоректний JSON' });
    }

    if (err.status) {
      return res.status(err.status).json({ error: 'Не вдалося прочитати тіло запиту' });
    }

    console.error('Помилка запиту до PostgreSQL:', err.message);
    return res.status(503).json({ error: 'База даних недоступна' });
  });

  return router;
}

module.exports = createLinksRouter;