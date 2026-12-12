import { MODULE_ID } from "../../constants.mjs";
import { getFeatureState } from "../registry.mjs";
import { findPortrait } from "../chat-portrait.mjs";
import { floatingWindow, byId } from "../../ui/window.mjs";
import { esc, dockSlot, playSound } from "../../ui/overlay.mjs";
import { FEATURE, on, isDM, participants, letterAvatar, imgAvatar, userColor, clock, fullTime, loadLocal, saveLocal } from "./shared.mjs";
import { speakerForSend } from "./composer.mjs";

/**
 * 귓속말(DM)
 *  - 귓속말은 채팅 탭에 나오지 않고 모두 여기서 주고받는다
 *  - 귓속말이 오면 왼쪽 아래(말풍선 단추 옆)에 보낸 사람과 내용이 잠깐 뜬다. 누르면 DM 창
 *  - '진행' 단추 위 말풍선 단추: 안 읽은 수, 누르면 DM 창
 *  - DM 창: 왼쪽 대화 상대 목록, 오른쪽 대화, 아래 입력칸. '새 대화'로 받는 사람(여러 명)을 고른다
 */
const WIN_ID = "crafter-dm";
let read = loadLocal("dmRead", {});         // 대화 키 → 마지막으로 읽은 시각
let selected = null;                         // 지금 연 대화 키
let composing = null;                        // 새 대화: 고르는 중인 사용자 id 목록
let win = null;
let pendingDraft = null;                     // 아직 메시지가 없는 새 대화 키

const keyOf = ids => ids.slice().sort().join(".");
const me = () => game.user.id;

/** 내가 볼 수 있는 대화들 */
function conversations() {
  const map = new Map();
  for (const m of game.messages?.contents ?? []) {
    if (!isDM(m) || !m.visible) continue;
    const ids = participants(m);
    const key = keyOf(ids);
    let c = map.get(key);
    if (!c) map.set(key, c = { key, ids, messages: [] });
    c.messages.push(m);
  }
  if (pendingDraft && !map.has(pendingDraft)) map.set(pendingDraft, { key: pendingDraft, ids: pendingDraft.split("."), messages: [], draft: true });
  return [...map.values()].sort((a, b) => (last(b)?.timestamp ?? Infinity) - (last(a)?.timestamp ?? Infinity));
}
const last = c => c.messages[c.messages.length - 1];
const unreadOf = c => c.messages.filter(m => m.author?.id !== me() && (m.timestamp ?? 0) > (read[c.key] ?? 0)).length;
export const totalDmUnread = () => conversations().reduce((n, c) => n + unreadOf(c), 0);

const others = c => c.ids.filter(id => id !== me()).map(id => game.users.get(id)).filter(Boolean);
function convTitle(c) {
  const o = others(c);
  if (!o.length) return "나에게";
  if (o.length === 1) return o[0].name;
  return `${o[0].name} 외 ${o.length - 1}명`;
}
function convAvatar(c) {
  const o = others(c);
  if (o.length !== 1) return `<span class="cc-avatar is-letter is-group" aria-hidden="true"><i class="fa-solid fa-users"></i></span>`;
  const u = o[0];
  const a = u.character;
  return a?.img && !a.img.includes("mystery-man") ? imgAvatar(a.img) : (u.avatar && !u.avatar.includes("mystery-man") ? imgAvatar(u.avatar) : letterAvatar(u.name, userColor(u)));
}
function msgAvatar(m) {
  const src = findPortrait(m, getFeatureState("chat-portrait")?.options ?? { source: "actor", userAvatar: true });
  return src ? imgAvatar(src) : letterAvatar(m.alias ?? m.author?.name, userColor(m.author));
}

function markRead(key) {
  const c = conversations().find(x => x.key === key);
  const t = last(c ?? { messages: [] })?.timestamp;
  if (!t) return;
  read[key] = Math.max(read[key] ?? 0, t);
  saveLocal("dmRead", read);
  renderLauncher();
}

/* ───────── 말풍선 단추 + 알림 ───────── */

function launcher() {
  if (!on()) { document.getElementById("cc-dm-launch")?.remove(); return null; }
  let el = document.getElementById("cc-dm-launch");
  const slot = dockSlot("stack");
  if (!el) {
    el = document.createElement("div");
    el.id = "cc-dm-launch";
    el.className = "cc-dm-launch cc-ui";
    el.innerHTML = `<button type="button" class="cc-dm-launch__btn" aria-label="귓속말 열기" data-tooltip="귓속말"><i class="fa-solid fa-comment-dots"></i><span class="cc-count" hidden></span></button>
      <div class="cc-dm-toasts" aria-live="polite"></div>`;
    el.querySelector(".cc-dm-launch__btn").addEventListener("click", () => openDM());
  }
  if (el.parentElement !== slot) slot.append(el);
  return el;
}

export function renderLauncher() {
  const el = launcher();
  if (!el) return;
  const n = totalDmUnread();
  const b = el.querySelector(".cc-count");
  b.hidden = n === 0;
  const t = n > 99 ? "99+" : String(n);
  if (b.textContent !== t) b.textContent = t;
  el.querySelector(".cc-dm-launch__btn").setAttribute("aria-label", n ? `귓속말 열기, 안 읽은 귓속말 ${n}개` : "귓속말 열기");
}

function notify(m) {
  const el = launcher();
  if (!el || !getFeatureState(FEATURE)?.options?.toast) return;
  const box = el.querySelector(".cc-dm-toasts");
  const key = keyOf(participants(m));
  const t = document.createElement("div");
  t.className = "cc-dm-toast";
  t.setAttribute("role", "button");
  t.tabIndex = 0;
  const text = (new DOMParser().parseFromString(m.content ?? "", "text/html").body.textContent ?? "").trim();
  t.innerHTML = `${msgAvatar(m)}<div class="cc-dm-toast__text"><div class="cc-dm-toast__head"><b>${esc(m.alias ?? m.author?.name)}</b>님의 귓속말 · 방금</div>
    <div class="cc-dm-toast__body">${esc(text.slice(0, 80))}</div></div>
    <button type="button" class="cc-dm-toast__x" aria-label="알림 닫기"><i class="fa-solid fa-xmark"></i></button>`;
  const close = () => { t.classList.add("is-leaving"); setTimeout(() => t.remove(), 200); };
  t.addEventListener("click", ev => {
    if (ev.target.closest(".cc-dm-toast__x")) return close();
    close();
    openDM(key);
  });
  t.addEventListener("keydown", ev => { if (ev.key === "Enter") { close(); openDM(key); } });
  box.append(t);
  while (box.children.length > 3) box.firstElementChild.remove();
  let timer = setTimeout(close, 6000);
  t.addEventListener("pointerenter", () => clearTimeout(timer));
  t.addEventListener("pointerleave", () => { timer = setTimeout(close, 2500); });
}

/* ───────── DM 창 ───────── */

export function openDM(key = null) {
  if (!on()) return;
  document.querySelectorAll(".cc-dm-toast").forEach(t => t.remove());
  if (key) { selected = key; composing = null; }
  if (!win?.el.isConnected) {
    // 예전 판(1.2.1까지)이 닫을 때 0 크기를 저장한 경우가 있어 너무 작거나 화면 밖이면 기본값으로
    const saved = loadLocal("dmWin", null);
    const w = Math.min(window.innerWidth - 20, Math.max(420, saved?.w ?? 560));
    const h = Math.min(window.innerHeight - 20, Math.max(320, saved?.h ?? 480));
    const fits = (v, size, max) => Number.isFinite(v) && v >= 0 && v + Math.min(size, 120) <= max ? v : undefined;
    win = floatingWindow({ id: WIN_ID, title: "귓속말", icon: "fa-solid fa-comment-dots", className: "cc-ui cc-dm",
      w, h, x: fits(saved?.x, w, window.innerWidth), y: fits(saved?.y, h, window.innerHeight),
      onMove: r => saveLocal("dmWin", r), onClose: () => { win = null; } });
    win.body.addEventListener("click", onClick);
    win.body.addEventListener("keydown", onKey);
  }
  render();
}

function render() {
  if (!win?.el.isConnected) return;
  const convs = conversations();
  if (!composing && (!selected || !convs.some(c => c.key === selected))) selected = convs[0]?.key ?? null;
  const cur = convs.find(c => c.key === selected);
  const list = convs.map(c => {
    const n = unreadOf(c);
    const lm = last(c);
    const prev = lm ? (new DOMParser().parseFromString(lm.content ?? "", "text/html").body.textContent ?? "").trim() : "새 대화";
    return `<button type="button" class="cc-dm-conv${c.key === selected && !composing ? " is-on" : ""}" data-key="${esc(c.key)}">
      ${convAvatar(c)}<span class="cc-dm-conv__text"><b>${esc(convTitle(c))}</b><small>${esc(prev.slice(0, 40))}</small></span>
      ${n ? `<span class="cc-count">${n > 99 ? "99+" : n}</span>` : ""}</button>`;
  }).join("");

  let right;
  if (composing) right = pickerHTML();
  else if (!cur) right = `<div class="cc-dm-empty"><i class="fa-solid fa-comment-dots"></i><p>아직 귓속말이 없어요.<br>'새 대화'로 받는 사람을 골라 보내 보세요.</p></div>`;
  else right = threadHTML(cur);

  win.body.innerHTML = `<div class="cc-dm__wrap">
    <nav class="cc-dm__list" aria-label="대화 목록">${list}
      <button type="button" class="cc-dm-new" data-new><i class="fa-solid fa-plus"></i>새 대화</button></nav>
    <section class="cc-dm__conv">${right}</section></div>`;
  const scroller = win.body.querySelector(".cc-dm__msgs");
  if (scroller) scroller.scrollTop = scroller.scrollHeight;
  if (cur && !composing) markRead(cur.key);
  win.body.querySelector(".cc-dm__input")?.focus();
}

function threadHTML(c) {
  const group = others(c).length > 1;
  let lastDay = "";
  const rows = c.messages.map(m => {
    const day = new Date(m.timestamp).toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
    const sep = day !== lastDay ? `<div class="cc-dm-day">${esc(day)}</div>` : "";
    lastDay = day;
    const mine = m.author?.id === me();
    const time = `<time class="cc-dm-time" data-tooltip="${esc(fullTime(m.timestamp))}">${esc(clock(m.timestamp))}</time>`;
    if (mine) return `${sep}<div class="cc-dm-row is-mine"><div class="cc-dm-bubble">${m.content}</div>${time}</div>`;
    return `${sep}<div class="cc-dm-row">${msgAvatar(m)}<div class="cc-dm-col">${group ? `<div class="cc-dm-name">${esc(m.alias ?? m.author?.name)}</div>` : ""}
      <div class="cc-dm-bubble">${m.content}</div></div>${time}</div>`;
  }).join("");
  const to = others(c);
  return `<header class="cc-dm__head"><i class="fa-solid fa-lock" aria-hidden="true"></i><span><b>${esc(to.map(u => u.name).join(", ") || "나")}</b>${to.length === 1 ? "님과" : "과(와)"} 나만 보는 대화</span></header>
    <div class="cc-dm__msgs" role="log" aria-live="polite">${rows || `<div class="cc-dm-empty is-small">첫 귓속말을 보내 보세요.</div>`}</div>
    <form class="cc-dm__send" data-key="${esc(c.key)}">
      <textarea class="cc-dm__input" rows="1" placeholder="${esc(to.length === 1 ? `${to[0].name}님에게 귓속말` : "귓속말 입력")}" aria-label="귓속말 입력"></textarea>
      <button type="submit" class="is-primary" aria-label="보내기"><i class="fa-solid fa-paper-plane"></i></button></form>`;
}

function pickerHTML() {
  const users = game.users.filter(u => u.id !== me()).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, "ko"));
  return `<header class="cc-dm__head"><i class="fa-solid fa-user-plus" aria-hidden="true"></i><span><b>새 대화</b> · 받는 사람을 고르세요</span></header>
    <div class="cc-dm-pick">${users.map(u => `<label class="cc-dm-pick__row"><input type="checkbox" value="${u.id}" ${composing.includes(u.id) ? "checked" : ""}>
      ${u.avatar && !u.avatar.includes("mystery-man") ? imgAvatar(u.avatar) : letterAvatar(u.name, userColor(u))}
      <span>${esc(u.name)}${u.isGM ? " (GM)" : ""}</span><small>${u.active ? "접속 중" : "접속 안 함"}</small></label>`).join("")}</div>
    <div class="cc-footer"><button type="button" data-cancel>취소</button><button type="button" class="is-primary" data-start ${composing.length ? "" : "disabled"}>대화 시작</button></div>`;
}

async function sendDM(key, text) {
  const ids = key.split(".").filter(id => id !== me());
  if (!ids.length) return ui.notifications?.warn("받는 사람이 없어요.");
  const content = `<p>${esc(text).replace(/\n/g, "<br>")}</p>`;
  await ChatMessage.create({ content, whisper: ids, speaker: speakerForSend(), flags: { [MODULE_ID]: { dm: true } } });
}

function onClick(ev) {
  const conv = ev.target.closest(".cc-dm-conv");
  if (conv) { selected = conv.dataset.key; composing = null; return render(); }
  if (ev.target.closest("[data-new]")) { composing = []; return render(); }
  if (ev.target.closest("[data-cancel]")) { composing = null; return render(); }
  if (ev.target.closest("[data-start]")) {
    const ids = [...new Set([me(), ...composing])];
    selected = keyOf(ids);
    composing = null;
    // 아직 메시지가 없는 대화도 열 수 있게 잠시 목록에 둔다
    pendingDraft = selected;
    return render();
  }
  const box = ev.target.closest(".cc-dm-pick__row input");
  if (box) {
    composing = [...win.body.querySelectorAll(".cc-dm-pick input:checked")].map(i => i.value);
    win.body.querySelector("[data-start]").disabled = !composing.length;
  }
}
function onKey(ev) {
  const ta = ev.target.closest(".cc-dm__input");
  if (!ta || ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
  ev.preventDefault();
  ta.form.requestSubmit();
}

document.addEventListener("submit", async ev => {
  const form = ev.target.closest?.(".cc-dm__send");
  if (!form) return;
  ev.preventDefault();
  const ta = form.querySelector(".cc-dm__input");
  const text = ta.value.trim();
  if (!text) return;
  ta.value = "";
  try { await sendDM(form.dataset.key, text); }
  catch (err) { console.error("crafter-core | 귓속말", err); ta.value = text; ui.notifications?.error("귓속말을 보내지 못했어요."); }
}, true);

/* ───────── 메시지 훅 ───────── */

export function onNewMessage(m) {
  if (!on() || !isDM(m) || !m.visible) return;
  const key = keyOf(participants(m));
  if (pendingDraft === key) pendingDraft = null;
  const viewing = win?.el.isConnected && selected === key && !composing;
  if (m.author?.id !== me()) {
    if (viewing) markRead(key);
    else { notify(m); playSound(); }
  }
  renderLauncher();
  if (win?.el.isConnected) render();
}

export function refreshDM() {
  renderLauncher();
  if (win?.el.isConnected) render();
}

export function closeDM() {
  win?.close();
  win = null;
  document.getElementById("cc-dm-launch")?.remove();
}
