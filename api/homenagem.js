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

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    return res.status(500).json({
      ok: false,
      error: 'Variável DATABASE_URL do Neon não configurada na Vercel.',
    });
  }

  try {
    const sql = neon(dbUrl);
    
    // GET: Reconstrói a homenagem completa a partir dos registros leves
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT id, payload FROM homenagem_turma_4ano
      `;

      if (!rows || rows.length === 0) {
        return res.status(200).json({ ok: true, data: null });
      }

      const metaRow = rows.find((r) => r.id === 'meta_2026');
      const legacyRow = rows.find((r) => r.id === 'main_2026');

      if (metaRow && metaRow.payload) {
        const students = rows
          .filter((r) => r.id.startsWith('st_item_'))
          .map((r) => r.payload);
        const extraMedia = rows
          .filter((r) => r.id.startsWith('ex_item_'))
          .map((r) => r.payload);

        return res.status(200).json({
          ok: true,
          data: {
            ...metaRow.payload,
            students,
            extraMedia,
          },
        });
      }

      if (legacyRow && legacyRow.payload) {
        return res.status(200).json({ ok: true, data: legacyRow.payload });
      }

      return res.status(200).json({ ok: true, data: null });
    }

    // POST: Salva em partes leves para nunca atingir o limite de 4.5MB da Vercel
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== 'object') {
        return res.status(400).json({ ok: false, error: 'Dados inválidos.' });
      }

      if (body.part === 'meta') {
        const jsonStr = JSON.stringify(body.data || {});
        await sql`
          INSERT INTO homenagem_turma_4ano (id, payload, updated_at)
          VALUES ('meta_2026', ${jsonStr}::jsonb, NOW())
          ON CONFLICT (id)
          DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
        `;
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'student' && body.id) {
        const rowId = 'st_item_' + String(body.id);
        const jsonStr = JSON.stringify(body.data || {});
        await sql`
          INSERT INTO homenagem_turma_4ano (id, payload, updated_at)
          VALUES (${rowId}, ${jsonStr}::jsonb, NOW())
          ON CONFLICT (id)
          DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
        `;
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'delete_student' && body.id) {
        const rowId = 'st_item_' + String(body.id);
        await sql`DELETE FROM homenagem_turma_4ano WHERE id = ${rowId}`;
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'extra' && body.id) {
        const rowId = 'ex_item_' + String(body.id);
        const jsonStr = JSON.stringify(body.data || {});
        await sql`
          INSERT INTO homenagem_turma_4ano (id, payload, updated_at)
          VALUES (${rowId}, ${jsonStr}::jsonb, NOW())
          ON CONFLICT (id)
          DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
        `;
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'delete_extra' && body.id) {
        const rowId = 'ex_item_' + String(body.id);
        await sql`DELETE FROM homenagem_turma_4ano WHERE id = ${rowId}`;
        return res.status(200).json({ ok: true });
      }

      // Fallback legado
      const jsonStr = JSON.stringify(body);
      await sql`
        INSERT INTO homenagem_turma_4ano (id, payload, updated_at)
        VALUES ('main_2026', ${jsonStr}::jsonb, NOW())
        ON CONFLICT (id)
        DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
      `;

      return res.status(200).json({ ok: true, message: 'Salvo no Neon com sucesso!' });
    }

    return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  } catch (err) {
    console.error('Erro no banco Neon:', err);
    return res.status(500).json({ ok: false, error: err.message || 'Erro interno no Neon.' });
  }
}