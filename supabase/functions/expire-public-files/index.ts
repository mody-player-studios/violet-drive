import { createClient } from "npm:@supabase/supabase-js@2.120.0";

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  const supplied = request.headers.get("x-violet-cleanup-secret") || "";

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceKey) return Response.json({ error: "Cleanup is not configured" }, { status: 503 });
  const supabase = createClient(projectUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authorized, error: authError } = await supabase.rpc("verify_violet_drive_cleanup", { p_token: supplied });
  if (!supplied || authError || authorized !== true) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date().toISOString();
  const { data: expired, error: listError } = await supabase.from("drive_files")
    .select("id,object_path")
    .eq("is_public", true)
    .lte("expires_at", now)
    .limit(1000);
  if (listError) return Response.json({ error: "Could not find expired files" }, { status: 500 });
  if (!expired?.length) return Response.json({ deleted: 0 });

  const { error: storageError } = await supabase.storage.from("drive-files").remove(expired.map((file) => file.object_path));
  if (storageError) return Response.json({ error: "Could not remove expired objects" }, { status: 502 });
  const ids = expired.map((file) => file.id);
  const { error: rowsError } = await supabase.from("drive_files")
    .delete()
    .in("id", ids)
    .eq("is_public", true)
    .lte("expires_at", now);
  if (rowsError) return Response.json({ error: "Objects removed; metadata cleanup will retry" }, { status: 500 });

  return Response.json({ deleted: ids.length });
});
