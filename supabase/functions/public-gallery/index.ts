const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Método não permitido." }), { status: 405, headers: cors });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceKey) return new Response(JSON.stringify({ error: "Galeria indisponível." }), { status: 503, headers: cors });

  const url = new URL(`${projectUrl}/rest/v1/drive_files`);
  url.searchParams.set("select", "id,name,mime_type,size_bytes,created_at,expires_at,is_public");
  url.searchParams.set("is_public", "eq.true");
  url.searchParams.set("expires_at", `gt.${new Date().toISOString()}`);
  url.searchParams.set("order", "created_at.desc");
  url.searchParams.set("limit", "200");

  try {
    const response = await fetch(url, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!response.ok) return new Response(JSON.stringify({ error: "Não foi possível carregar a galeria." }), { status: 502, headers: cors });
    const rows = await response.json();
    const files = rows.map((file: Record<string, unknown>) => ({
      id: file.id,
      name: file.name,
      mime_type: file.mime_type,
      size_bytes: file.size_bytes,
      created_at: file.created_at,
      expires_at: file.expires_at,
      is_public: true,
    }));
    return new Response(JSON.stringify({ files }), { status: 200, headers: cors });
  } catch {
    return new Response(JSON.stringify({ error: "Erro ao consultar a galeria." }), { status: 500, headers: cors });
  }
});
