import { neon } from '@neondatabase/serverless';

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '4mb',
    },
  },
};

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      error: 'Método não permitido.',
    });
  }
if (req.method === "POST") {
  const expectedPassword = process.env.HOMENAGEM_ADMIN_PASSWORD;
  const receivedPassword = req.headers["x-admin-password"];

  if (!expectedPassword || receivedPassword !== expectedPassword) {
    return res.status(401).json({
      ok: false,
      error: "Senha de gravação incorreta ou não configurada.",
    });
  }
}

  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    return res.status(500).json({
      ok: false,
      error: 'DATABASE_URL não está disponível nesta função da Vercel.',
    });
  }

  try {
    const sql = neon(databaseUrl);

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT id, data
        FROM homenagem_state
        ORDER BY id
      `;

      if (!rows || rows.length === 0) {
        return res.status(200).json({ ok: true, data: null });
      }

      const metaRow = rows.find((row) => row.id === 'meta_2026');
      const legacyRow = rows.find((row) => row.id === 'main_2026');

      if (metaRow && metaRow.data) {
        const students = rows
          .filter((row) => String(row.id).startsWith('st_item_'))
          .map((row) => row.data);

        const extraMedia = rows
          .filter((row) => String(row.id).startsWith('ex_item_'))
          .map((row) => row.data);

        return res.status(200).json({
          ok: true,
          data: {
            ...metaRow.data,
            students,
            extraMedia,
          },
        });
      }

      if (legacyRow && legacyRow.data) {
        return res.status(200).json({
          ok: true,
          data: legacyRow.data,
        });
      }

      return res.status(200).json({ ok: true, data: null });
    }

    let body = req.body;

    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({
          ok: false,
          error: 'O corpo da solicitação não contém JSON válido.',
        });
      }
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({
        ok: false,
        error: 'Dados inválidos.',
      });
    }

    const part = body.part;

    if (part === 'meta') {
      const jsonData = JSON.stringify(body.data || {});

      await sql`
        INSERT INTO homenagem_state (id, data, updated_at)
        VALUES ('meta_2026', ${jsonData}::jsonb, NOW())
        ON CONFLICT (id)
        DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = NOW()
      `;

      return res.status(200).json({ ok: true });
    }

    if (part === 'student' || part === 'extra') {
      if (body.id === undefined || body.id === null || String(body.id) === '') {
        return res.status(400).json({
          ok: false,
          error: 'O registro precisa ter um id.',
        });
      }

      const prefix = part === 'student' ? 'st_item_' : 'ex_item_';
      const rowId = prefix + String(body.id);
      const jsonData = JSON.stringify(body.data || {});

      await sql`
        INSERT INTO homenagem_state (id, data, updated_at)
        VALUES (${rowId}, ${jsonData}::jsonb, NOW())
        ON CONFLICT (id)
        DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = NOW()
      `;

      return res.status(200).json({ ok: true });
    }

    if (part === 'delete_student' || part === 'delete_extra') {
      if (body.id === undefined || body.id === null || String(body.id) === '') {
        return res.status(400).json({
          ok: false,
          error: 'É necessário informar o id do registro a excluir.',
        });
      }

      const prefix = part === 'delete_student' ? 'st_item_' : 'ex_item_';
      const rowId = prefix + String(body.id);

      await sql`
        DELETE FROM homenagem_state
        WHERE id = ${rowId}
      `;

      return res.status(200).json({ ok: true });
    }

    const legacyJson = JSON.stringify(body);

    await sql`
      INSERT INTO homenagem_state (id, data, updated_at)
      VALUES ('main_2026', ${legacyJson}::jsonb, NOW())
      ON CONFLICT (id)
      DO UPDATE SET
        data = EXCLUDED.data,
        updated_at = NOW()
    `;

    return res.status(200).json({
      ok: true,
      message: 'Salvo no Neon com sucesso.',
    });
  } catch (err) {
    console.error('Erro na API do Neon:', err);

    return res.status(500).json({
      ok: false,
      error: err?.message || 'Erro interno na API do Neon.',
    });
  }
}
