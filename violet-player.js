const style = document.createElement("style");
style.textContent = `
.violet-player-dialog{width:min(1100px,calc(100% - 24px));max-width:1100px;height:min(92vh,850px);max-height:92vh;padding:0;border:1px solid #70538f;border-radius:22px;background:#100b18;color:#faf7ff;box-shadow:0 30px 100px #000b;overflow:hidden}
.violet-player-dialog::backdrop{background:#05020cdd;backdrop-filter:blur(8px)}
.vp-shell{height:100%;display:grid;grid-template-rows:auto 1fr auto;min-height:0}
.vp-head,.vp-foot{display:flex;align-items:center;gap:12px;padding:14px 18px;background:#171120;border-bottom:1px solid #ffffff12}
.vp-foot{justify-content:space-between;border:0;border-top:1px solid #ffffff12}
.vp-title{font:700 15px/1.3 Inter,system-ui,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.vp-count,.vp-status{color:#b8adc6;font:500 12px/1.4 Inter,system-ui,sans-serif;white-space:nowrap}
.vp-button{display:inline-grid;place-items:center;min-width:40px;height:40px;padding:0 12px;border:1px solid #49375e;border-radius:12px;background:#241b31;color:#f9f4ff;font:700 16px/1 system-ui;cursor:pointer}
.vp-button:hover{background:#37254a;border-color:#9c72d3}
.vp-button:disabled{opacity:.38;cursor:default}
.vp-download{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font:650 13px/1 system-ui}
.vp-stage{position:relative;min-height:0;overflow:auto;display:grid;place-items:center;background:radial-gradient(ellipse at center,#21172d,#08060c 75%)}
.vp-stage img,.vp-stage video{display:block;max-width:100%;max-height:100%;object-fit:contain}
.vp-stage img{cursor:zoom-in;transition:transform .18s;transform-origin:center}
.vp-stage img.vp-zoomed{max-width:none;max-height:none;width:auto;height:auto;min-width:100%;min-height:100%;object-fit:contain;transform:scale(1.65);cursor:zoom-out}
.vp-empty{padding:24px;text-align:center;color:#c8bdd4;font:500 14px/1.5 Inter,system-ui,sans-serif}
@media(max-width:600px){.violet-player-dialog{width:100%;height:100%;max-height:100%;border-radius:0}.vp-head,.vp-foot{padding:11px}.vp-button{min-width:38px;height:38px}.vp-download{font-size:12px}.vp-stage img.vp-zoomed{transform:scale(1.3)}}
`;
document.head.append(style);

let dialog;
let items = [];
let index = 0;
let resolveSource = item => item.url || item.src;
let activeObjectUrl = "";
let busy = false;

function ensureDialog() {
  if (dialog) return;
  dialog = document.createElement("dialog");
  dialog.className = "violet-player-dialog";
  dialog.setAttribute("aria-label", "Violet Player");
  dialog.innerHTML = `<div class="vp-shell">
    <header class="vp-head"><button class="vp-button" data-action="prev" aria-label="Mídia anterior">‹</button><div class="vp-title" id="vpTitle">Violet Player</div><span class="vp-count" id="vpCount"></span><button class="vp-button vp-download" id="vpDownload" aria-label="Baixar arquivo" title="Baixar">↓</button><button class="vp-button" data-action="close" aria-label="Fechar player">×</button></header>
    <main class="vp-stage" id="vpStage"><div class="vp-empty" id="vpStatus" role="status" aria-live="polite">Carregando mídia…</div></main>
    <footer class="vp-foot"><span class="vp-status">Violet Player · Fotos e vídeos</span><div><button class="vp-button" data-action="next" aria-label="Próxima mídia">›</button></div></footer>
  </div>`;
  document.body.append(dialog);
  dialog.addEventListener("click", event => {
    if (event.target === dialog) dialog.close();
    const button = event.target.closest("[data-action]");
    if (!button) return;
    if (button.dataset.action === "close") dialog.close();
    if (button.dataset.action === "prev") show(index - 1);
    if (button.dataset.action === "next") show(index + 1);
  });
  dialog.addEventListener("close", () => {
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = "";
  });
  document.addEventListener("keydown", event => {
    if (!dialog.open) return;
    if (event.key === "ArrowLeft") show(index - 1);
    if (event.key === "ArrowRight") show(index + 1);
  });
}

async function show(nextIndex) {
  if (busy || !items.length) return;
  index = (nextIndex + items.length) % items.length;
  busy = true;
  const item = items[index];
  const stage = dialog.querySelector("#vpStage");
  const status = document.createElement("div");
  status.className = "vp-empty";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const shownIndex = index;
  const title = dialog.querySelector("#vpTitle");
  const count = dialog.querySelector("#vpCount");
  const download = dialog.querySelector("#vpDownload");
  title.textContent = item.title || item.name || "Mídia Violet";
  count.textContent = items.length > 1 ? `${index + 1} / ${items.length}` : "";
  dialog.querySelector('[data-action="prev"]').disabled = items.length < 2;
  dialog.querySelector('[data-action="next"]').disabled = items.length < 2;
  stage.replaceChildren(status);
  status.textContent = "Carregando mídia…";
  try {
    const src = await resolveSource(item);
    if (!src) throw new Error("Não foi possível abrir este arquivo.");
    if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = String(src).startsWith("blob:") ? String(src) : "";
    stage.replaceChildren();
    const isImage = item.type === "image" || (item.mime_type || item.mime || "").startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(item.name || item.title || "");
    const media = document.createElement(isImage ? "img" : "video");
    media.src = src;
    media.alt = isImage ? (item.title || item.name || "Foto") : "";
    if (!isImage) { media.controls = true; media.autoplay = true; media.playsInline = true; media.preload = "metadata"; }
    if (isImage) media.addEventListener("click", () => media.classList.toggle("vp-zoomed"));
    media.addEventListener("error", () => {
      if (dialog.open && index === shownIndex) {
        status.textContent = isImage ? "Esta foto não pôde ser carregada." : "Este vídeo não pôde ser reproduzido pelo navegador.";
        stage.replaceChildren(status);
      }
    }, { once: true });
    stage.append(media);
    download.href = src;
    download.download = item.name || item.title || "violet-media";
    download.target = "_blank";
    download.rel = "noopener";
    busy = false;
  } catch (error) {
    status.textContent = error.message || "Não foi possível abrir a mídia.";
    busy = false;
  }
}

export const VioletPlayer = {
  open(mediaItems, startIndex = 0, sourceResolver) {
    ensureDialog();
    items = mediaItems || [];
    index = startIndex;
    resolveSource = sourceResolver || (item => item.url || item.src);
    if (!items.length) return;
    if (!dialog.open) dialog.showModal();
    show(index);
  }
};
