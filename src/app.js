import { VioletPlayer } from "../violet-player.js?v=b2d7fee";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.0";

const SUPABASE_URL = "https://zbfubfxlmjjbdfgxlskn.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_kd0R-P1JlqVLmAg3JlRoiw_zILpoB7q";
const BUCKET = "drive-files";
const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const $ = (selector) => document.querySelector(selector);
const filesEl = $("#files");
const statusEl = $("#status");
const authDialog = $("#authDialog");
const uploadDialog = $("#uploadDialog");
const accountArea = $("#accountArea");
let user = null;
let view = "mine";
let files = [];

const formatSize = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
};
const formatDate = (date) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(date));
const daysLeft = (date) => Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 86400000));
const iconFor = (mime = "") => mime.startsWith("image/") ? "▧" : mime.startsWith("video/") ? "▶" : mime.startsWith("audio/") ? "♫" : mime.includes("pdf") ? "▤" : "▱";
const safeName = (name) => name.replace(/[\u0000-\u001f\\/:*?"<>|]/g, "_").trim().slice(0, 180) || "arquivo";

function setStatus(message = "", kind = "") {
  statusEl.textContent = message;
  statusEl.className = `status ${kind}`;
}

function updateAccount() {
  accountArea.replaceChildren();
  if (!user) {
    const button = document.createElement("button");
    button.className = "btn btn-quiet";
    button.textContent = "Entrar na conta";
    button.onclick = () => authDialog.showModal();
    accountArea.append(button);
    $("#sideAuth").textContent = "♙  Entrar ou criar conta";
    $("#spaceInfo").textContent = "Entre para guardar arquivos privados.";
  } else {
    const pill = document.createElement("div");
    pill.className = "account-pill";
    const email = document.createElement("span");
    email.className = "account-email";
    email.textContent = user.email || "Minha conta";
    const avatar = document.createElement("span");
    avatar.className = "avatar";
    avatar.textContent = (user.email || "V").slice(0, 1).toUpperCase();
    const signOut = document.createElement("button");
    signOut.className = "btn btn-quiet btn-small";
    signOut.textContent = "Sair";
    signOut.onclick = async () => { await supabase.auth.signOut(); };
    pill.append(email, avatar, signOut);
    accountArea.append(pill);
    $("#sideAuth").textContent = "♙  Conta conectada";
    $("#spaceInfo").textContent = "Arquivos privados ficam visíveis só para você.";
  }
}

function fileCard(file, isGallery) {
  const card = document.createElement("article");
  card.className = "file-card";
  const top = document.createElement("div"); top.className = "file-top";
  const icon = document.createElement("div"); icon.className = "file-icon"; icon.textContent = iconFor(file.mime_type);
  const badge = document.createElement("span"); badge.className = `badge ${file.is_public ? "public" : "private"}`; badge.textContent = file.is_public ? "Público" : "Privado";
  top.append(icon, badge);
  const name = document.createElement("div"); name.className = "file-name"; name.textContent = file.name; name.title = file.name;
  const meta = document.createElement("div"); meta.className = "file-meta"; meta.textContent = `${formatSize(file.size_bytes)} · ${formatDate(file.created_at)}`;
  card.append(top, name, meta);
  if (file.is_public && file.expires_at) {
    const expiry = document.createElement("div"); expiry.className = "file-expiry";
    expiry.innerHTML = `◷ <span>Expira em <strong>${daysLeft(file.expires_at)} dias</strong></span>`;
    card.append(expiry);
  }
  const actions = document.createElement("div"); actions.className = "file-actions";
  const download = document.createElement("a"); download.className = "btn btn-quiet btn-small"; download.href = file.is_public ? `${FUNCTIONS_URL}/public-file?id=${encodeURIComponent(file.id)}` : "#"; download.textContent = "Baixar";
  if (!file.is_public) download.onclick = async (event) => { event.preventDefault(); await downloadPrivate(file); };
  actions.append(download);
  const isMedia = (file.mime_type || "").startsWith("image/") || (file.mime_type || "").startsWith("video/");
  if (isMedia) {
    const open = document.createElement("button");
    open.className = "btn btn-primary btn-small";
    open.type = "button";
    open.textContent = "Abrir no Violet Player";
    open.onclick = () => {
      const mediaFiles = files.filter(item => (item.mime_type || "").startsWith("image/") || (item.mime_type || "").startsWith("video/"));
      const start = mediaFiles.findIndex(item => item.id === file.id);
      VioletPlayer.open(mediaFiles, Math.max(0, start), async item => {
        if (item.is_public) return `${FUNCTIONS_URL}/public-file?id=${encodeURIComponent(item.id)}`;
        const { data, error } = await supabase.storage.from(BUCKET).download(item.object_path);
        if (error) throw error;
        return URL.createObjectURL(data);
      });
    };
    actions.append(open);
  }
  if (!isGallery) {
    const toggle = document.createElement("button"); toggle.className = "btn btn-quiet btn-small"; toggle.textContent = file.is_public ? "Tornar privado" : "Publicar"; toggle.onclick = () => toggleVisibility(file);
    const remove = document.createElement("button"); remove.className = "btn btn-quiet btn-small"; remove.textContent = "Excluir"; remove.onclick = () => deleteFile(file);
    actions.append(toggle, remove);
  }
  card.append(actions);
  return card;
}

function render() {
  const query = $("#search").value.trim().toLowerCase();
  const shown = files.filter((file) => file.name.toLowerCase().includes(query));
  filesEl.replaceChildren();
  if (!shown.length) {
    const empty = document.createElement("div"); empty.className = "empty";
    const icon = document.createElement("div"); icon.className = "empty-icon"; icon.textContent = view === "mine" ? "▱" : "◉";
    const title = document.createElement("b"); title.textContent = view === "mine" ? (user ? "Seu espaço está pronto" : "Entre para ver seus arquivos") : "A galeria ainda está vazia";
    const hint = document.createElement("span"); hint.textContent = view === "mine" ? (user ? "Envie algo para começar. Arquivos ficam privados por padrão." : "A Galeria pública continua aberta enquanto isso.") : "Quando alguém compartilhar um arquivo, ele aparecerá aqui por até 30 dias.";
    empty.append(icon, title, hint);
    if (view === "mine" && user) { const btn = document.createElement("button"); btn.className = "btn btn-primary btn-small"; btn.style.marginTop = "14px"; btn.textContent = "Enviar primeiro arquivo"; btn.onclick = () => uploadDialog.showModal(); empty.append(btn); }
    filesEl.append(empty); return;
  }
  for (const file of shown) filesEl.append(fileCard(file, view === "gallery"));
}

async function loadFiles() {
  setStatus(view === "mine" && !user ? "Entre na sua conta para ver seus arquivos privados." : "Carregando arquivos…");
  if (view === "mine") {
    if (!user) { files = []; setStatus(); render(); return; }
    const { data, error } = await supabase.from("drive_files").select("id,name,object_path,mime_type,size_bytes,is_public,created_at,expires_at").eq("owner_id", user.id).order("created_at", { ascending: false });
    if (error) { files = []; setStatus(error.message, "error"); render(); return; }
    files = data || [];
  } else {
    try {
      const response = await fetch(`${FUNCTIONS_URL}/public-gallery`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível abrir a galeria.");
      files = data.files || [];
    } catch (error) { files = []; setStatus(error.message || "Falha ao carregar a galeria.", "error"); render(); return; }
  }
  setStatus(files.length ? `${files.length} arquivo(s)` : "");
  render();
}

async function downloadPrivate(file) {
  setStatus(`Preparando ${file.name}…`);
  const { data, error } = await supabase.storage.from(BUCKET).download(file.object_path);
  if (error) { setStatus(error.message, "error"); return; }
  const link = document.createElement("a"); link.href = URL.createObjectURL(data); link.download = file.name; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  setStatus();
}

async function toggleVisibility(file) {
  if (!user) return;
  const { error } = await supabase.from("drive_files").update({ is_public: !file.is_public }).eq("id", file.id).eq("owner_id", user.id);
  if (error) { setStatus(error.message, "error"); return; }
  await loadFiles();
}

async function deleteFile(file) {
  if (!user || !confirm(`Excluir “${file.name}” permanentemente?`)) return;
  const { error: storageError } = await supabase.storage.from(BUCKET).remove([file.object_path]);
  if (storageError) { setStatus(storageError.message, "error"); return; }
  const { error } = await supabase.from("drive_files").delete().eq("id", file.id).eq("owner_id", user.id);
  if (error) { setStatus(error.message, "error"); return; }
  setStatus("Arquivo excluído.", "success"); await loadFiles();
}

$("#authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const email = form.elements.email.value.trim();
  const password = form.elements.password.value;
  $("#authStatus").textContent = "Entrando…";
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  $("#authStatus").textContent = error ? error.message : "Conta conectada.";
  if (!error) authDialog.close();
});

$("#signUp").addEventListener("click", async () => {
  const form = $("#authForm");
  if (!form.reportValidity()) return;
  $("#authStatus").textContent = "Criando conta…";
  const { data, error } = await supabase.auth.signUp({ email: form.elements.email.value.trim(), password: form.elements.password.value, options: { emailRedirectTo: window.location.href } });
  $("#authStatus").textContent = error ? error.message : data.session ? "Conta criada e conectada." : "Conta criada. Entre com seu e-mail e senha para continuar.";
});

$("#uploadForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!user) { uploadDialog.close(); authDialog.showModal(); return; }
  const form = event.currentTarget;
  const file = form.elements.file.files[0];
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) { $("#uploadStatus").textContent = "O limite por arquivo é 50 MB."; return; }
  const isPublic = form.elements.visibility.value === "public";
  const name = safeName(form.elements.name.value || file.name);
  const ext = file.name.includes(".") ? file.name.split(".").pop().replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) : "bin";
  const objectPath = `${user.id}/${crypto.randomUUID()}/${crypto.randomUUID()}.${ext}`;
  const button = $("#submitUpload"); button.disabled = true; $("#uploadStatus").textContent = "Enviando arquivo…";
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(objectPath, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (uploadError) { $("#uploadStatus").textContent = uploadError.message; button.disabled = false; return; }
  const { error: metadataError } = await supabase.from("drive_files").insert({ owner_id: user.id, name, object_path: objectPath, mime_type: file.type || "application/octet-stream", size_bytes: file.size, is_public: isPublic });
  if (metadataError) {
    await supabase.storage.from(BUCKET).remove([objectPath]);
    $("#uploadStatus").textContent = metadataError.message; button.disabled = false; return;
  }
  $("#uploadStatus").textContent = isPublic ? "Publicado na galeria por 30 dias." : "Arquivo privado enviado.";
  form.reset(); document.querySelector('.choice input[value="private"]').closest(".choice").classList.add("selected"); document.querySelector('.choice input[value="public"]').closest(".choice").classList.remove("selected");
  await loadFiles(); setTimeout(() => uploadDialog.close(), 850); button.disabled = false;
});

document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", async () => {
  view = button.dataset.view;
  document.querySelectorAll("[data-view]").forEach((item) => item.classList.toggle("active", item === button));
  const isMine = view === "mine";
  $("#viewTitle").textContent = isMine ? "Meus arquivos" : "Galeria pública";
  $("#viewSubtitle").textContent = isMine ? "Seus arquivos privados e os que você compartilhou." : "Arquivos compartilhados com todo mundo por até 30 dias.";
  $("#openUpload").hidden = !isMine;
  $("#viewNotice").hidden = !isMine;
  $("#search").value = "";
  await loadFiles();
}));
$("#search").addEventListener("input", render);
$("#openAuth").onclick = () => authDialog.showModal();
$("#sideAuth").onclick = () => user ? accountArea.querySelector("button")?.click() : authDialog.showModal();
$("#openUpload").onclick = () => user ? uploadDialog.showModal() : authDialog.showModal();
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
document.querySelectorAll('.choice input[name="visibility"]').forEach((input) => input.addEventListener("change", () => document.querySelectorAll(".choice").forEach((choice) => choice.classList.toggle("selected", choice.contains(input)))));
$("#uploadForm").elements.file.addEventListener("change", (event) => {
  const file = event.currentTarget.files[0];
  const nameField = $("#uploadForm").elements.name;
  if (file && !nameField.value) nameField.value = file.name;
});
supabase.auth.onAuthStateChange((_event, session) => {
  user = session?.user || null;
  updateAccount();
  if (view === "mine") loadFiles();
});
const { data: initialSession } = await supabase.auth.getSession();
user = initialSession.session?.user || null;
updateAccount();
await loadFiles();
