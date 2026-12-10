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
      error: 'DATABASE_URL não está disponível neste ambiente da Vercel.',
    });
  }

  try {
    const sql = neon(dbUrl);

    // Salva ou atualiza uma linha na tabela existente.
    const saveRow = async (id, data) => {
      const json = JSON.stringify(data ?? {});

      await sql`
        INSERT INTO homenagem_state (id, data, updated_at)
        VALUES (${id}, ${json}::jsonb, NOW())
        ON CONFLICT (id)
        DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = NOW()
      `;
    };

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT id, data
        FROM homenagem_state
      `;

      if (!rows || rows.length === 0) {
        return res.status(200).json({ ok: true, data: null });
      }

      const metaRow = rows.find((row) => row.id === 'meta_2026');
      const legacyRow = rows.find((row) => row.id === 'main_2026');

      if (metaRow) {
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

      if (legacyRow) {
        return res.status(200).json({
          ok: true,
          data: legacyRow.data,
        });
      }

      return res.status(200).json({ ok: true, data: null });
    }

    if (req.method === 'POST') {
      let body = req.body;

      if (typeof body === 'string') {
        body = JSON.parse(body);
      }

      if (!body || typeof body !== 'object') {
        return res.status(400).json({
          ok: false,
          error: 'Dados inválidos.',
        });
      }

      if (body.part === 'meta') {
        await saveRow('meta_2026', body.data || {});
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'student' && body.id) {
        await saveRow(`st_item_${String(body.id)}`, body.data || {});
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'delete_student' && body.id) {
        const rowId = `st_item_${String(body.id)}`;

        await sql`
          DELETE FROM homenagem_state
          WHERE id = ${rowId}
        `;

        return res.status(200).json({ ok: true });
      }

      if (body.part === 'extra' && body.id) {
        await saveRow(`ex_item_${String(body.id)}`, body.data || {});
        return res.status(200).json({ ok: true });
      }

      if (body.part === 'delete_extra' && body.id) {
        const rowId = `ex_item_${String(body.id)}`;

        await sql`
          DELETE FROM homenagem_state
          WHERE id = ${rowId}
        `;

        return res.status(200).json({ ok: true });
      }

      // Compatibilidade com dados enviados no formato antigo.
      await saveRow('main_2026', body);

      return res.status(200).json({
        ok: true,
        message: 'Salvo no Neon com sucesso.',
      });
    }

    return res.status(405).json({
      ok: false,
      error: 'Método não permitido.',
    });
  } catch (err) {
    console.error('Erro no banco Neon:', err);

    return res.status(500).json({
      ok: false,
      error: err.message || 'Erro interno no Neon.',
    });
  }
}
