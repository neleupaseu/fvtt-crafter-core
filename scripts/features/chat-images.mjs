import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { emitSocket } from "../net/socket.mjs";
import { esc } from "../ui/overlay.mjs";

/**
 * 채팅 이미지: 채팅 입력란에 이미지를 붙여넣거나 끌어다 놓으면,
 * 한 번에 들어온 이미지 묶음에 대해 "채팅에 올리기 / 화면에 띄우기"를 한 번만 묻는다.
 * 채팅 메시지 속 이미지 링크도 그림으로 보여 준다.
 */
const FEATURE = "chat-images";
const IMG_EXT = /\.(png|jpe?g|gif|webp|avif|svg)(\?.*)?$/i;

const isChatInput = el => el instanceof HTMLTextAreaElement && (el.id === "chat-message" || !!el.closest(".chat-form"));

/* ───────── 이미지 준비: 업로드 권한이 있으면 서버에 올리고, 없으면 압축해서 메시지에 넣는다 ───────── */

async function shrinkToDataURL(file, maxSide = 1280, quality = 0.85) {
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

async function uploadFile(file) {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  const dir = `${MODULE_ID}/chat/${game.world.id}`;
  if (FP && game.user.can?.("FILES_UPLOAD")) {
    try {
      for (const part of [MODULE_ID, `${MODULE_ID}/chat`, dir]) {
        try { await FP.createDirectory("data", part, {}); } catch { /* 이미 있음 */ }
      }
      const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
      const named = new File([file], `${Date.now()}-${game.user.id}.${ext}`, { type: file.type });
      const res = await FP.upload("data", dir, named, {}, { notify: false });
      if (res?.path) return res.path;
    } catch (err) { console.warn("crafter-core | 이미지 업로드 실패, 메시지에 직접 넣습니다.", err); }
  }
  return shrinkToDataURL(file);
}

async function prepare(items) {
  const out = [];
  for (const it of items) {
    if (it instanceof File) out.push(await uploadFile(it));
    else if (typeof it === "string") out.push(it);
  }
  return out.filter(Boolean);
}

/* ───────── 묶음 선택 창 ─────────
 * 창이 떠 있는 동안 더 붙여넣거나 끌어다 놓거나 '추가'를 누르면 같은 묶음에 쌓인다.
 * 보낼 곳은 마지막에 한 번만 고른다. */

let pending = [];          // { item: File|string, preview: string }
let picker = null;

function previewOf(item) { return item instanceof File ? URL.createObjectURL(item) : item; }
function releasePreviews(list) { list.forEach(p => p.preview.startsWith("blob:") && URL.revokeObjectURL(p.preview)); }

function addToPending(items) {
  pending.push(...items.map(item => ({ item, preview: previewOf(item) })));
  if (picker) renderThumbs();
  else openPicker();
}

function renderThumbs() {
  const box = picker.querySelector(".crafter-imgpick__thumbs");
  box.innerHTML = pending.map((p, i) => `<div class="crafter-imgpick__thumb"><img src="${esc(p.preview)}" alt="">
    <button type="button" data-remove="${i}" aria-label="빼기"><i class="fa-solid fa-xmark"></i></button></div>`).join("")
    + `<button type="button" class="crafter-imgpick__add" data-add aria-label="이미지 추가"><i class="fa-solid fa-plus"></i><span>추가</span></button>`;
  picker.querySelector("h2").textContent = `이미지 ${pending.length}장`;
  picker.querySelector(".crafter-form__intro").textContent = pending.length > 1
    ? "이 이미지들을 한꺼번에 어디에 보여 줄까요?" : "이 이미지를 어디에 보여 줄까요?";
  picker.querySelectorAll("[data-pick=chat], [data-pick=popup]").forEach(b => b.disabled = !pending.length);
}

function openPicker() {
  document.getElementById("crafter-imgpick")?.remove();
  picker = document.createElement("div");
  picker.id = "crafter-imgpick";
  picker.className = "crafter-center is-dim is-modal";
  picker.innerHTML = `<div class="crafter-center__panel crafter-form crafter-imgpick tone-info" role="dialog" aria-modal="true">
    <header><i class="fa-solid fa-image"></i><h2></h2></header>
    <div class="crafter-imgpick__thumbs"></div>
    <p class="crafter-option__hint">이 창이 떠 있는 동안 더 붙여넣거나 끌어다 놓으면 같이 보내져요.</p>
    <p class="crafter-form__intro"></p>
    <div class="crafter-imgpick__choices">
      <button type="button" data-pick="chat"><i class="fa-solid fa-comment"></i><strong>채팅에 올리기</strong><small>채팅 기록에 남아요</small></button>
      <button type="button" data-pick="popup"><i class="fa-solid fa-display"></i><strong>화면에 띄우기</strong><small>모두의 화면에 그림 창으로 떠요</small></button>
    </div>
    <footer><button type="button" data-pick="">취소</button></footer>
    <input type="file" accept="image/*" multiple hidden data-file>
  </div>`;
  document.body.append(picker);
  const fileInput = picker.querySelector("[data-file]");
  fileInput.addEventListener("change", () => {
    const files = [...fileInput.files].filter(f => f.type.startsWith("image/"));
    fileInput.value = "";
    if (files.length) addToPending(files);
  });
  picker.addEventListener("click", ev => {
    const rm = ev.target.closest("[data-remove]");
    if (rm) { releasePreviews(pending.splice(Number(rm.dataset.remove), 1)); return renderThumbs(); }
    if (ev.target.closest("[data-add]")) return fileInput.click();
    const pick = ev.target.closest("[data-pick]");
    if (pick) finish(pick.dataset.pick || null);
  });
  picker.addEventListener("dragover", ev => { ev.preventDefault(); picker.classList.add("is-over"); });
  picker.addEventListener("dragleave", ev => { if (ev.target === picker) picker.classList.remove("is-over"); });
  document.addEventListener("keydown", onPickerKey);
  renderThumbs();
  picker.querySelector("[data-pick=chat]").focus();
}

function onPickerKey(ev) { if (ev.key === "Escape" && picker) finish(null); }

async function finish(mode) {
  const batch = pending;
  pending = [];
  picker?.remove();
  picker = null;
  document.removeEventListener("keydown", onPickerKey);
  releasePreviews(batch);
  if (mode && batch.length) await send(mode, batch.map(p => p.item));
}

/* ───────── 보내기 ───────── */

async function send(mode, items) {
  const srcs = await prepare(items);
  if (!srcs.length) return;
  if (mode === "chat") {
    const content = `<div class="crafter-chat-images">${srcs.map(s => `<img src="${esc(s)}" alt="" class="crafter-chat-img">`).join("")}</div>`;
    await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker() });
  } else {
    emitSocket("handout", {
      title: `${game.user.name}님이 보낸 이미지`,
      blocks: srcs.map(src => ({ kind: "image", src })),
      autoClose: 0, from: game.user.name, fromChatImage: true
    });
  }
}

function handleImages(items) {
  if (!items.length) return;
  if (getFeatureState(FEATURE).options.ask === false && !picker) return send("chat", items);
  addToPending(items);
}

/* ───────── 입력 이벤트 ───────── */

function onPaste(ev) {
  if (!isEnabled(FEATURE) || !(isChatInput(ev.target) || picker)) return;
  const files = [...(ev.clipboardData?.files ?? [])].filter(f => f.type.startsWith("image/"));
  if (!files.length) return;
  ev.preventDefault();
  handleImages(files);
}

function onDrop(ev) {
  if (!isEnabled(FEATURE)) return;
  const ta = ev.target.closest?.(".chat-form, #chat-message, .crafter-chatbox, #crafter-imgpick");
  if (!ta) return;
  picker?.classList.remove("is-over");
  const files = [...(ev.dataTransfer?.files ?? [])].filter(f => f.type.startsWith("image/"));
  const uri = ev.dataTransfer?.getData("text/uri-list") || ev.dataTransfer?.getData("text/plain") || "";
  const urls = files.length ? [] : uri.split(/\s+/).filter(u => /^https?:\/\//.test(u) && IMG_EXT.test(u));
  if (!files.length && !urls.length) return;
  ev.preventDefault();
  ev.stopPropagation();
  handleImages(files.length ? files : urls);
}

/** 메시지 속 이미지 링크 → 그림 */
function linkToImage(message, html) {
  if (!isEnabled(FEATURE)) return;
  html.querySelectorAll(".message-content a[href]").forEach(a => {
    const href = a.getAttribute("href");
    if (!IMG_EXT.test(href) || a.querySelector("img")) return;
    a.innerHTML = `<img src="${esc(href)}" alt="" class="crafter-chat-img">`;
  });
  html.querySelectorAll(".crafter-chat-img").forEach(img => {
    if (img.dataset.bound) return;
    img.dataset.bound = "1";
    img.addEventListener("click", ev => {
      ev.preventDefault();
      const IP = foundry.applications?.apps?.ImagePopout;
      if (IP) new IP({ src: img.src, window: { title: "이미지" } }).render({ force: true });
      else window.open(img.src, "_blank");
    });
  });
}

export const chatImagesFeature = {
  setup() {
    document.addEventListener("paste", onPaste, true);
    document.addEventListener("drop", onDrop, true);
    Hooks.on("renderChatMessageHTML", linkToImage);
  }
};
