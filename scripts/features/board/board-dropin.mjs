import { registerBoardPart, board, createCard } from "./board.mjs";
import { uploadImage, imagesFrom } from "../../ui/image-upload.mjs";

/**
 * 그림 바로 붙이기: 수사 보드에
 *  - 컴퓨터 탐색기·브라우저에서 이미지 파일(또는 이미지 주소)을 끌어다 놓으면 놓은 자리에,
 *  - Ctrl+V로 붙여넣으면 마우스가 있는 자리(없으면 화면 가운데)에 사진 카드로 붙는다.
 * 업로드 권한이 있으면 서버에 올리고, 없으면 줄인 그림을 카드에 바로 넣는다(ui/image-upload.mjs).
 */
const SUB = "board";
let last = null;   // 마지막 마우스 위치 (보드 위에 있을 때만)

const editable = t => !!t?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']");

/** 화면 좌표 → 카드 왼쪽 위(무대 좌표). 여러 장이면 조금씩 비껴 놓는다 */
function spotAt(x, y, i) {
  const p = board.toStage(x, y);
  return { x: Math.round(p.x - 130 + i * 34), y: Math.round(p.y - 40 + i * 28) };
}
function centerPoint() {
  const r = board.root?.querySelector(".cb-viewport")?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 400, y: 300 };
}
const baseName = f => /^(image|clipboard|unknown)(\.[a-z0-9]+)?$/i.test(f?.name ?? "") ? "" : (f?.name ?? "").replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 40);

async function place({ files, urls }, at) {
  const total = files.length + urls.length;
  if (!total) return false;
  if (!board.mayEdit({ kind: "card" })) { ui.notifications.warn("지금은 보드를 고칠 수 없어요."); return true; }
  const note = total > 1 || files.some(f => f.size > 1.5e6) ? ui.notifications.info(`그림 ${total}장을 붙이는 중이에요…`) : null;
  let i = 0;
  for (const f of files) {
    try {
      const img = await uploadImage(f, SUB, { fallbackSide: 1024 });
      await createCard({ type: "image", img, title: baseName(f), ...spotAt(at.x, at.y, i++) });
    } catch (err) { console.warn("crafter-core | 보드 그림 붙이기 실패", err); ui.notifications.error(`'${f.name}'을(를) 붙이지 못했어요.`); }
  }
  for (const u of urls) await createCard({ type: "image", img: u, title: "", ...spotAt(at.x, at.y, i++) });
  if (note && typeof note.remove === "function") note.remove();
  return true;
}

function bind(root) {
  if (root._dropin) return;
  root._dropin = true;
  const doc = root.ownerDocument;
  const vp = root.querySelector(".cb-viewport");
  root.addEventListener("pointermove", ev => { last = vp?.contains(ev.target) ? { x: ev.clientX, y: ev.clientY } : null; });
  root.addEventListener("pointerleave", () => { last = null; });
  // 끌어다 놓기: 파일이나 주소를 끌고 들어오면 안내를 띄운다
  let depth = 0;
  const hasImage = dt => [...(dt?.types ?? [])].some(t => t === "Files" || t === "text/uri-list");
  root.addEventListener("dragenter", ev => { if (!hasImage(ev.dataTransfer)) return; depth++; root.classList.add("is-dropping-image"); });
  root.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; root.classList.remove("is-dropping-image"); } });
  root.addEventListener("dragover", ev => {
    if (!hasImage(ev.dataTransfer) || !vp?.contains(ev.target)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
  });
  root.addEventListener("drop", async ev => {
    depth = 0; root.classList.remove("is-dropping-image");
    if (!vp?.contains(ev.target)) return;
    const got = imagesFrom(ev.dataTransfer);
    if (!got.files.length && !got.urls.length) return;
    ev.preventDefault();
    ev.stopPropagation();
    await place(got, { x: ev.clientX, y: ev.clientY });
  });
  // 붙여넣기: 보드가 열려 있고 마우스가 보드 위에 있거나 초점이 보드 안에 있을 때
  const onPaste = async ev => {
    if (!board.root?.isConnected) return;
    if (editable(ev.target) || ev.target?.closest?.(".cb-modal")) return;
    if (!last && !root.contains(doc.activeElement)) return;
    const got = imagesFrom(ev.clipboardData);
    if (!got.files.length && !got.urls.length) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    await place(got, last ?? centerPoint());
  };
  doc.addEventListener("paste", onPaste, true);
  root._dropinOff = () => doc.removeEventListener("paste", onPaste, true);
}

registerBoardPart({
  id: "dropin",
  render: () => { if (board.root) bind(board.root); },
  onClose: () => { board.root?._dropinOff?.(); last = null; }
});
