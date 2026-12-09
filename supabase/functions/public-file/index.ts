const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, range",
  "Access-Control-Expose-Headers": "Content-Disposition, Content-Length, Content-Range, Accept-Ranges",
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: cors });

  const id = new URL(request.url).searchParams.get("id") || "";
  if (!uuidPattern.test(id)) return new Response("File not found", { status: 404, headers: cors });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceKey) return new Response("File service unavailable", { status: 503, headers: cors });

  try {
    const query = new URL(`${projectUrl}/rest/v1/drive_files`);
    query.searchParams.set("select", "id,name,object_path,mime_type,expires_at");
    query.searchParams.set("id", `eq.${id}`);
    query.searchParams.set("is_public", "eq.true");
    query.searchParams.set("expires_at", `gt.${new Date().toISOString()}`);
    query.searchParams.set("limit", "1");
    const metadataResponse = await fetch(query, { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } });
    if (!metadataResponse.ok) return new Response("File not found", { status: 404, headers: cors });
    const [file] = await metadataResponse.json();
    if (!file) return new Response("File not found or expired", { status: 404, headers: cors });

    const encodedPath = String(file.object_path).split("/").map(encodeURIComponent).join("/");
    const objectUrl = `${projectUrl}/storage/v1/object/authenticated/drive-files/${encodedPath}`;
    const storageHeaders: Record<string, string> = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
    const range = request.headers.get("range");
    if (range) storageHeaders.Range = range;
    const objectResponse = await fetch(objectUrl, { method: request.method, headers: storageHeaders });
    if (!objectResponse.ok) return new Response("File unavailable", { status: objectResponse.status === 404 ? 404 : 502, headers: cors });

    const safeName = String(file.name).replace(/[\r\n\"\\]/g, "_");
    const headers = new Headers(cors);
    headers.set("Content-Type", String(file.mime_type || "application/octet-stream"));
    headers.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`);
    headers.set("Cache-Control", "private, no-store, max-age=0");
    headers.set("X-Content-Type-Options", "nosniff");
    for (const name of ["Accept-Ranges", "Content-Length", "Content-Range"]) {
      const value = objectResponse.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(request.method === "HEAD" ? null : objectResponse.body, { status: objectResponse.status, headers });
  } catch {
    return new Response("Unable to retrieve file", { status: 500, headers: cors });
  }
});
