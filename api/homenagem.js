import { neon } from '@neondatabase/serverless';

// Configura limite maior para suportar o envio das fotos comprimidas em WebP
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '45mb',
    },
  },
};

export default async function handler(req, res) {
  // Permite acesso de qualquer origem (CORS)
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

    // Cria automaticamente a tabela se ela ainda não existir no Neon
    await sql`
      CREATE TABLE IF NOT EXISTS homenagem_turma_4ano (
        id TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `;

    // GET: Carrega todas as fotos e dados salvos para os pais e alunos
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT payload FROM homenagem_turma_4ano WHERE id = 'main_2026' LIMIT 1
      `;
      if (rows.length > 0 && rows[0].payload) {
        return res.status(200).json({ ok: true, data: rows[0].payload });
      }
      return res.status(200).json({ ok: true, data: null });
    }

    // POST: Salva os dados atualizados pela professora no banco Neon
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== 'object') {
        return res.status(400).json({ ok: false, error: 'Dados inválidos.' });
      }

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