import { uploadImage, imagesFrom, logDrag, readClipboardImages, isPasteKey, isTyping } from "../ui/image-upload.mjs";
import { esc, briefInfo } from "../ui/overlay.mjs";
import { isEnabled } from "./registry.mjs";
import { handleImages } from "./chat-images.mjs";

/**
 * 메인 화면(장면)에 그림 파일 끌어다 놓기
 *  - GM: 놓은 자리에 이미지 타일로 붙는다(서버에 올린 그림, 크기는 원본 그대로이되 칸 6개 너비를 넘지 않게).
 *  - 플레이어: 타일을 만들 권한이 없으니 '채팅 이미지'로 넘긴다(채팅으로 보낼지 핸드아웃으로 보여 줄지 고르는 창).
 * Foundry 기본 끌어다 놓기(액터·아이템·저널 등 문서)는 파일이 아니라 JSON 글자로 오므로 건드리지 않는다.
 */

const hasImage = dt => [...(dt?.types ?? [])].some(t => t === "Files" || t === "text/uri-list");
const isFoundryData = dt => { try { const d = JSON.parse(dt?.getData?.("text/plain") || ""); return !!d?.type; } catch { return false; } };
const onCanvas = ev => {
  const view = globalThis.canvas?.ready && canvas.scene ? canvas.app?.view : null;
  return !!view && document.elementFromPoint(ev.clientX, ev.clientY) === view;
};

function toWorld(cx, cy) {
  const m = canvas.stage.worldTransform, r = canvas.app.view.getBoundingClientRect();
  const det = m.a * m.d - m.b * m.c || 1, x = cx - r.left - m.tx, y = cy - r.top - m.ty;
  return { x: (m.d * x - m.c * y) / det, y: (m.a * y - m.b * x) / det };
}
const naturalSize = src => new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({ w: 400, h: 300 }); i.src = src; });

async function placeTiles({ files, urls }, at) {
  const grid = canvas.dimensions?.size ?? 100, max = grid * 6;
  const srcs = [];
  for (const f of files) {
    try { srcs.push(await uploadImage(f, "scene", { fallbackSide: 1600 })); }
    catch (err) { console.warn("crafter-core | 장면 그림 올리기 실패", err); ui.notifications.warn(`'${esc(f.name)}'을(를) 올리지 못했어요.`); }
  }
  srcs.push(...urls);
  const data = [];
  for (const [i, src] of srcs.entries()) {
    const n = await naturalSize(src);
    const k = Math.min(1, max / Math.max(n.w, n.h));
    const width = Math.round(n.w * k), height = Math.round(n.h * k);
    data.push({ texture: { src }, x: Math.round(at.x - width / 2 + i * grid / 2), y: Math.round(at.y - height / 2 + i * grid / 2), width, height });
  }
  if (!data.length) return;
  try { await canvas.scene.createEmbeddedDocuments("Tile", data); }
  catch (err) { console.error("crafter-core | 타일 만들기 실패", err); return ui.notifications.warn("그림을 장면 타일로 붙이지 못했어요. 콘솔(F12)의 crafter-core 오류를 확인해 주세요."); }
  briefInfo(`그림 ${data.length}장을 장면에 타일로 붙였어요.`, 1500);
}

let on = false;
function onDragOver(ev) {
  const ok = on && hasImage(ev.dataTransfer) && onCanvas(ev);
  logDrag(`메인 화면 · 기능 ${on ? "켜짐" : "꺼짐"} · 장면 ${globalThis.canvas?.ready ? "준비됨" : "없음"}`, ev, ok);
  if (!ok) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "copy";
}
async function onDrop(ev) {
  logDrag(`메인 화면 · 기능 ${on ? "켜짐" : "꺼짐"}`, ev, on && hasImage(ev.dataTransfer) && onCanvas(ev) && !isFoundryData(ev.dataTransfer));
  if (!on || !hasImage(ev.dataTransfer) || !onCanvas(ev) || isFoundryData(ev.dataTransfer)) return;
  const got = imagesFrom(ev.dataTransfer);
  if (!got.files.length && !got.urls.length) return;
  ev.preventDefault();
  ev.stopPropagation();
  await useImages(got, ev);
}

/* 붙여넣기: 마우스가 장면 위에 있을 때 Ctrl+V → GM은 그 자리에 타일, 플레이어는 채팅·핸드아웃.
 * Foundry가 Ctrl+V(복사한 토큰 붙여넣기)를 먼저 처리하며 paste 이벤트를 막으므로, 키를 누를 때 클립보드를 직접 읽는다.
 * 클립보드에 그림이 없으면 아무것도 하지 않아 Foundry 붙여넣기는 그대로 된다. */
let pointer = null, pastedAt = 0;
window.addEventListener("pointermove", ev => { pointer = { clientX: ev.clientX, clientY: ev.clientY }; }, { capture: true, passive: true });
async function useImages(got, at) {
  if (game.user.isGM) return placeTiles(got, toWorld(at.clientX, at.clientY));
  const items = got.files.length ? got.files : got.urls;
  if (isEnabled("chat-images")) return handleImages(items);
  ui.notifications.info("장면에 그림을 붙이는 건 GM만 할 수 있어요. 채팅 이미지 기능을 켜면 채팅이나 핸드아웃으로 보낼 수 있어요.");
}
window.addEventListener("keydown", async ev => {
  if (!on || !isPasteKey(ev) || ev.repeat || isTyping(ev.target) || !pointer || !onCanvas(pointer)) return;
  const at = pointer, t0 = Date.now();
  const got = await readClipboardImages();
  if (pastedAt >= t0 || (!got.files.length && !got.urls.length)) return;
  pastedAt = Date.now();
  await useImages(got, at);
}, true);
window.addEventListener("paste", async ev => {
  if (!on || isTyping(ev.target) || !pointer || !onCanvas(pointer)) return;
  const got = imagesFrom(ev.clipboardData);
  if (!got.files.length && !got.urls.length) return;
  ev.preventDefault();
  pastedAt = Date.now();
  await useImages(got, pointer);
}, true);

// 기능이 꺼져 있어도 진단 기록은 남도록, 불러오는 즉시 창 전체(capture)에 건다
window.addEventListener("dragenter", onDragOver, true);
window.addEventListener("dragover", onDragOver, true);
window.addEventListener("drop", onDrop, true);
console.info("crafter-core | 끌기 감지 준비됨 (그림 끌어다 놓기)");
export function setCanvasDrop(enabled) { on = enabled; }
