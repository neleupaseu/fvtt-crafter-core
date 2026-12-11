import { MODULE_ID } from "../constants.mjs";

/**
 * 이미지 파일 올리기: 업로드 권한이 있으면 서버(data/crafter-core/<sub>/<월드>)에 올리고 그 경로를,
 * 권한이 없거나 실패하면 크기를 줄인 data URL을 돌려준다. 채팅 이미지와 수사 보드가 함께 쓴다.
 */
export async function shrinkToDataURL(file, maxSide = 1280, quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/webp", quality);
  } finally { URL.revokeObjectURL(url); }
}

export async function uploadImage(file, sub = "images", { fallbackSide = 1280 } = {}) {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  const dir = `${MODULE_ID}/${sub}/${game.world?.id ?? "world"}`;
  if (FP && game.user.can?.("FILES_UPLOAD")) {
    try {
      for (const part of [MODULE_ID, `${MODULE_ID}/${sub}`, dir]) {
        try { await FP.createDirectory("data", part, {}); } catch { /* 이미 있음 */ }
      }
      const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
      const named = new File([file], `${Date.now()}-${game.user.id}-${Math.random().toString(36).slice(2, 6)}.${ext}`, { type: file.type });
      const res = await FP.upload("data", dir, named, {}, { notify: false });
      if (res?.path) return res.path;
    } catch (err) { console.warn("crafter-core | 이미지 업로드 실패, 줄여서 직접 넣습니다.", err); }
  }
  // 움직이는 GIF는 줄이면(webp 정지 그림) 움직임이 사라지므로, 작으면 그대로 넣는다
  if (file.type === "image/gif") {
    if (file.size <= 2.5e6) return rawDataURL(file);
    ui.notifications?.warn("GIF가 커서(2.5MB 넘음) 움직이지 않는 그림으로 줄여서 넣어요. 업로드 권한이 있으면 그대로 올라가요.");
  }
  return shrinkToDataURL(file, fallbackSide);
}

const rawDataURL = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

/** PDF 올리기: 업로드 권한이 있으면 서버에, 없으면 작은 파일(3MB 이하)만 그대로 넣는다 */
export async function uploadPdf(file, sub = "pdf") {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  const dir = `${MODULE_ID}/${sub}/${game.world?.id ?? "world"}`;
  if (FP && game.user.can?.("FILES_UPLOAD")) {
    try {
      for (const part of [MODULE_ID, `${MODULE_ID}/${sub}`, dir]) { try { await FP.createDirectory("data", part, {}); } catch { /* 이미 있음 */ } }
      const safe = file.name.replace(/[^\w.\-가-힣]+/g, "_").slice(-60);
      const res = await FP.upload("data", dir, new File([file], `${Date.now()}-${safe}`, { type: file.type }), {}, { notify: false });
      if (res?.path) return res.path;
    } catch (err) { console.warn("crafter-core | PDF 업로드 실패", err); }
  }
  if (file.size > 3e6) throw new Error("PDF가 너무 커요(3MB 넘음). 업로드 권한이 있는 사람(GM)이 넣어 주세요.");
  return rawDataURL(file);
}
export const isPdf = f => f?.type === "application/pdf" || /\.pdf$/i.test(f?.name ?? "");
export const isPdfUrl = s => /^https?:\/\/\S+\.pdf(\?\S*)?$/i.test(s) || /^data:application\/pdf/i.test(s);

/** 끌어다 놓기·붙여넣기 데이터에서 이미지 파일과 이미지 주소를 꺼낸다 */
export const isImageUrl = s => /^data:image\//i.test(s) || /^https?:\/\/\S+\.(png|jpe?g|gif|webp|avif|svg)(\?\S*)?$/i.test(s);
export function imagesFrom(dt) {
  if (!dt) return { files: [], urls: [], pdfs: [], pdfUrls: [] };
  const pdfs = [...(dt.files ?? [])].filter(isPdf);
  const files = [...(dt.files ?? [])].filter(f => f.type.startsWith("image/"));
  if (!files.length) for (const it of dt.items ?? []) if (it.kind === "file" && it.type.startsWith("image/")) { const f = it.getAsFile(); if (f) files.push(f); }
  const urls = files.length ? [] : String(dt.getData?.("text/uri-list") || dt.getData?.("text/plain") || "")
    .split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith("#") && isImageUrl(s));
  const pdfUrls = files.length ? [] : String(dt.getData?.("text/uri-list") || "").split(/\r?\n/).map(x => x.trim()).filter(isPdfUrl);
  return { files, urls, pdfs, pdfUrls };
}

/** 진단 기록은 평소엔 끄고, 콘솔에서 localStorage.setItem("crafter-core.debug","1") 하면 켠다 */
export const debugOn = () => { try { return localStorage.getItem("crafter-core.debug") === "1"; } catch { return false; } };

/** 끌어다 놓기 진단: 콘솔(F12)에 'crafter-core | 끌기'로 무엇이 들어왔고 받았는지 짧게 남긴다(1.5초에 한 번) */
let dragLogAt = 0;
export function logDrag(where, ev, accepted) {
  if (!debugOn()) return;
  const now = Date.now();
  if (ev.type !== "drop" && now - dragLogAt < 1500) return;
  dragLogAt = now;
  const t = ev.target;
  console.info(`crafter-core | 끌기 ${ev.type} (${where})`, { 받음: accepted, 종류: [...(ev.dataTransfer?.types ?? [])],
    대상: t?.id ? `#${t.id}` : (t?.className?.baseVal ?? t?.className ?? t?.tagName), 이미막힘: ev.defaultPrevented });
}

/**
 * 클립보드에서 그림 읽기 (비동기 Clipboard API).
 * Foundry는 Ctrl+V를 자기 단축키(복사한 토큰 붙여넣기)로 먼저 처리하면서 브라우저 기본 붙여넣기를 막아,
 * 글 쓰는 칸 밖에서는 paste 이벤트가 오지 않는다. 그래서 키를 누를 때 클립보드를 직접 읽는다.
 * 권한이 없거나 읽을 수 없으면 빈 결과.
 */
export async function readClipboardImages() {
  const out = { files: [], urls: [] };
  try {
    if (!navigator.clipboard?.read) return out;
    for (const item of await navigator.clipboard.read()) {
      const t = item.types.find(x => x.startsWith("image/"));
      if (t) { const b = await item.getType(t); out.files.push(new File([b], `clipboard.${t.split("/")[1] || "png"}`, { type: t })); continue; }
      if (!out.files.length && item.types.includes("text/plain")) {
        const s = (await (await item.getType("text/plain")).text()).trim();
        if (isImageUrl(s)) out.urls.push(s);
      }
    }
  } catch (err) { if (debugOn()) console.info("crafter-core | 클립보드를 읽지 못했어요(권한 또는 그림 아님).", err?.message ?? err); }
  return out;
}
export const isPasteKey = ev => (ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.code === "KeyV";
export const isTyping = t => !!t?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true'], .ProseMirror, prose-mirror");
