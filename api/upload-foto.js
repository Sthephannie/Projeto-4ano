export const config = {
  api: {
    bodyParser: {
      sizeLimit: "4mb",
    },
  },
};

function safeSegment(value) {
  return String(value || "item").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
}

function extensionFor(contentType) {
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
  };

  return extensions[contentType] || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      ok: false,
      error: "Método não permitido.",
    });
  }

  const expectedPassword = process.env.HOMENAGEM_ADMIN_PASSWORD;
  const receivedPassword = req.headers["x-admin-password"];

  if (!expectedPassword || receivedPassword !== expectedPassword) {
    return res.status(401).json({
      ok: false,
      error: "Senha de gravação incorreta ou não configurada.",
    });
  }

  const projectUrl = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_BUCKET || "homenagem-fotos";

  if (!projectUrl || !serviceKey) {
    return res.status(500).json({
      ok: false,
      error: "Faltam as variáveis do Supabase nas configurações da Vercel.",
    });
  }

  const dataUrl = req.body?.dataUrl;

  if (typeof dataUrl !== "string") {
    return res.status(400).json({
      ok: false,
      error: "A imagem não foi recebida.",
    });
  }

  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([\s\S]+)$/);

  if (!match) {
    return res.status(400).json({
      ok: false,
      error: "Formato não permitido. Envie uma imagem JPEG, PNG, WebP ou GIF.",
    });
  }

  const contentType = match[1];
  const base64 = match[2];
  const extension = extensionFor(contentType);
  const fileBuffer = Buffer.from(base64, "base64");

  if (!fileBuffer.length) {
    return res.status(400).json({
      ok: false,
      error: "A imagem recebida está vazia ou inválida.",
    });
  }

  if (fileBuffer.length > 2_500_000) {
    return res.status(413).json({
      ok: false,
      error: "A imagem ainda está grande. Comprima ou reduza a foto antes do envio.",
    });
  }

  const folder = safeSegment(req.body?.folder);
  const objectName = `${crypto.randomUUID()}.${extension}`;
  const storagePath = `homenagem/${folder}/${objectName}`;
  const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");

  try {
    const uploadResponse = await fetch(
      `${projectUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
      {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": contentType,
          "x-upsert": "true",
        },
        body: fileBuffer,
      }
    );

    const responseText = await uploadResponse.text();

    if (!uploadResponse.ok) {
      console.error("Erro do Supabase Storage:", responseText);
      return res.status(502).json({
        ok: false,
        error: "O Supabase não aceitou o upload da imagem. Confira o bucket e as variáveis da Vercel.",
      });
    }

    const publicUrl =
      `${projectUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;

    return res.status(200).json({
      ok: true,
      publicUrl,
      storagePath,
    });
  } catch (error) {
    console.error("Erro ao enviar imagem ao Supabase:", error);

    return res.status(500).json({
      ok: false,
      error: "Não foi possível enviar a imagem ao Supabase.",
    });
  }
}
