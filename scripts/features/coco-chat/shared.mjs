import { MODULE_ID } from "../../constants.mjs";
import { isEnabled } from "../registry.mjs";
import { esc } from "../../ui/overlay.mjs";

/**
 * 코코포리아식 채팅의 공용 도구.
 * 메시지 모양·입력란·채팅 탭·귓속말(DM)이 함께 쓴다.
 */
export const FEATURE = "coco-chat";
export const on = () => isEnabled(FEATURE);
export const flagOf = (message, key) => message?.flags?.[MODULE_ID]?.[key];

/** 귓속말 대화(DM)로 다룰 메시지: 굴림이 아닌 일반 귓속말. GM만 보는 굴림·블라인드는 채팅에 남긴다 */
export function isDM(message) {
  if (!message?.whisper?.length || message.blind) return false;
  if (message.isRoll || message.rolls?.length) return false;
  return true;
}

/** 대화 참여자(보낸 사람 + 받는 사람) */
export function participants(message) {
  const ids = new Set([message.author?.id ?? message.user?.id, ...(message.whisper ?? [])].filter(Boolean));
  return [...ids].sort();
}

/** 이름 첫 글자 아바타 */
export function letterAvatar(name, color, cls = "cc-avatar") {
  const ch = [...String(name ?? "?").trim()][0] ?? "?";
  const style = color ? ` style="--cc-av:${esc(color)}"` : "";
  return `<span class="${cls} is-letter"${style} aria-hidden="true">${esc(ch)}</span>`;
}

export function imgAvatar(src, cls = "cc-avatar") {
  return `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy">`;
}

const DEFAULT_IMAGES = new Set(["icons/svg/mystery-man.svg", "icons/svg/mystery-man-black.svg"]);
export const usableImg = src => !!src && !DEFAULT_IMAGES.has(src);

export const userColor = user => user?.color?.css ?? (typeof user?.color === "string" ? user.color : null);

/** "오후 8:12" / 마우스 올리면 "2026. 12. 10. 오후 8:20:31" */
export function clock(ts) {
  const d = new Date(ts ?? Date.now());
  return d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
}
export function fullTime(ts) {
  return new Date(ts ?? Date.now()).toLocaleString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit", hour: "numeric", minute: "2-digit", second: "2-digit" });
}

/** 채팅 화면이 지금 보이는지 (사이드바가 펼쳐져 있고 채팅 탭이 열려 있는지) */
export function chatVisible() {
  const log = document.querySelector("#chat .chat-log, #chat-log, .chat-sidebar .chat-log");
  return !!log && log.getClientRects().length > 0 && getComputedStyle(log).visibility !== "hidden";
}

/** 클라이언트 저장 (localStorage) */
export function loadLocal(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(`${MODULE_ID}.${key}`)); return v ?? fallback; } catch { return fallback; }
}
export function saveLocal(key, value) {
  try { localStorage.setItem(`${MODULE_ID}.${key}`, JSON.stringify(value)); } catch { /* 저장 공간 없음 */ }
}

/* ───────── 작은 떠 있는 메뉴 (바깥을 누르거나 Esc로 닫힘) ───────── */
let openPop = null;
export function closePopover() {
  openPop?.close();
}
/**
 * anchor 위(공간이 없으면 아래)에 붙는 작은 메뉴.
 * @returns {{el:HTMLElement, close:Function}}
 */
export function popover(anchor, html, { className = "", place = "above", onClose } = {}) {
  closePopover();
  const el = document.createElement("div");
  el.className = `cc-pop cc-ui ${className}`;
  el.setAttribute("role", "menu");
  el.innerHTML = html;
  document.body.append(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left));
  let top = place === "above" && r.top - h - 6 > 8 ? r.top - h - 6 : r.bottom + 6;
  if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  const outside = ev => { if (!el.contains(ev.target) && !anchor.contains(ev.target)) close(); };
  const key = ev => { if (ev.key === "Escape") { ev.stopPropagation(); close(); anchor.focus?.(); } };
  const close = () => {
    if (!el.isConnected) return;
    el.remove();
    document.removeEventListener("pointerdown", outside, true);
    document.removeEventListener("keydown", key, true);
    if (openPop?.el === el) openPop = null;
    onClose?.();
  };
  setTimeout(() => {
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
  });
  openPop = { el, close };
  return openPop;
}
