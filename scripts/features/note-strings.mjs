import { MODULE_ID } from "../constants.mjs";
import { newId } from "../net/world-store.mjs";

/**
 * 메모 압정과 실.
 * 메모마다 위쪽 가운데에 압정이 있다. 압정을 끌어 다른 메모에 놓으면 실로 잇는다(끄는 동안 실이 커서를 따라온다).
 * 압정을 그냥 누르면 압정 색, 실을 누르면 실 색·끊기 메뉴가 뜬다.
 * 실은 화면 전체를 덮는 SVG 한 장에 그린다(클릭은 실 위에서만 받는다).
 * 연결은 내 브라우저에 저장된다(공개받은 메모와도 이을 수 있다).
 */
const LINKS = "noteLinks";
const LAST = "noteStringColor";
export const STRING_COLORS = ["#C0392B", "#E67E22", "#E6B800", "#2E8B57", "#2F6FB5", "#7D3C98", "#2B2B2B", "#F2F2F2"];
export const PIN_COLORS = ["#D63A3A", "#F28C28", "#F2C230", "#3BAA5C", "#3478D4", "#8E5BD0", "#3A3A3A", "#FAFAFA"];

let links = [];
let svg = null;
let drag = null;
let scheduled = false;
const watched = new WeakSet();
let styleObserver = null;
let bodyObserver = null;

export function registerStringSettings() {
  game.settings.register(MODULE_ID, LINKS, { scope: "client", config: false, type: Array, default: [] });
  game.settings.register(MODULE_ID, LAST, { scope: "client", config: false, type: String, default: STRING_COLORS[0] });
}

export function loadLinks() {
  links = foundry.utils.deepClone(game.settings.get(MODULE_ID, LINKS) ?? []);
  ensureLayer();
  scheduleRedraw();
}

const saveLinks = () => game.settings.set(MODULE_ID, LINKS, links);
const noteEl = id => document.getElementById(`crafter-note-${id}`);
const idOf = el => el?.id?.replace("crafter-note-", "");

/* ───────── 그리기 층 ───────── */

function ensureLayer() {
  if (svg?.isConnected) return svg;
  svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.id = "crafter-strings";
  svg.setAttribute("aria-hidden", "true");
  document.body.append(svg);
  svg.addEventListener("click", ev => {
    const g = ev.target.closest?.("[data-link]");
    if (g) stringMenu(g.dataset.link, ev.clientX, ev.clientY);
  });
  styleObserver ??= new MutationObserver(scheduleRedraw);
  bodyObserver ??= new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(n => n.classList?.contains("crafter-note")))) scheduleRedraw();
  });
  bodyObserver.observe(document.body, { childList: true });
  window.addEventListener("resize", scheduleRedraw);
  return svg;
}

export function scheduleRedraw() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => { scheduled = false; redraw(); });
}

/** 압정 자리 (메모 위쪽 가운데) */
function pinPoint(el) {
  const pin = el.querySelector(":scope > .crafter-pin");
  const r = (pin ?? el).getBoundingClientRect();
  return pin ? { x: r.left + r.width / 2, y: r.top + r.height * 0.45 } : { x: r.left + r.width / 2, y: r.top + 4 };
}

/** 늘어진 실 모양: 거리에 비례해 아래로 처진다 */
function sagPath(a, b) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const sag = Math.min(90, 12 + dist * 0.18);
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + sag;
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

function redraw() {
  if (!svg?.isConnected) return;
  const notes = [...document.querySelectorAll(".crafter-note")];
  for (const el of notes) if (!watched.has(el)) { watched.add(el); styleObserver.observe(el, { attributes: true, attributeFilter: ["style", "class"] }); }
  // 가장 위 메모 바로 위층에 실을 둔다 (다른 Foundry 창이 더 위면 그 창이 실을 가린다)
  const top = Math.max(100, ...notes.map(el => Number(el.style.zIndex) || 0));
  svg.style.zIndex = String(top + 1);
  const parts = [];
  for (const l of links) {
    const a = noteEl(l.a), b = noteEl(l.b);
    if (!a || !b) continue;
    const d = sagPath(pinPoint(a), pinPoint(b));
    parts.push(`<g data-link="${l.id}" style="--string:${l.color}"><path class="crafter-string__hit" d="${d}"/><path class="crafter-string__shadow" d="${d}"/><path class="crafter-string" d="${d}"/></g>`);
  }
  if (drag?.moved) parts.push(`<g class="is-drawing" style="--string:${drag.color}"><path class="crafter-string__shadow" d="${drag.d}"/><path class="crafter-string" d="${drag.d}"/></g>`);
  svg.innerHTML = parts.join("");
}

/* ───────── 압정 ───────── */

/** 메모 창에 압정을 단다 */
export function attachPin(el, noteId, color, { onColor } = {}) {
  ensureLayer();
  el.querySelector(":scope > .crafter-pin")?.remove();
  const pin = document.createElement("button");
  pin.type = "button";
  pin.className = "crafter-pin";
  pin.style.setProperty("--pin", color || PIN_COLORS[0]);
  pin.setAttribute("aria-label", "압정: 끌어서 다른 메모와 실로 잇기, 누르면 색 바꾸기");
  pin.dataset.tooltip = "끌어서 다른 메모와 잇기 · 누르면 색";
  el.append(pin);
  pin.addEventListener("pointerdown", ev => startDrag(ev, noteId, pin, onColor));
  scheduleRedraw();
}

export function setPinColor(noteId, color) {
  noteEl(noteId)?.querySelector(":scope > .crafter-pin")?.style.setProperty("--pin", color);
}

function startDrag(ev, from, pin, onColor) {
  if (ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();
  const sx = ev.clientX, sy = ev.clientY;
  drag = { from, moved: false, color: game.settings.get(MODULE_ID, LAST) || STRING_COLORS[0], d: "" };
  pin.setPointerCapture?.(ev.pointerId);
  const move = e => {
    if (!drag.moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) return;
    drag.moved = true;
    document.body.classList.add("crafter-stringing");
    const a = pinPoint(noteEl(from) ?? pin);
    drag.d = sagPath(a, { x: e.clientX, y: e.clientY });
    document.querySelectorAll(".crafter-note.is-target").forEach(n => n.classList.remove("is-target"));
    const target = noteAt(e.clientX, e.clientY);
    if (target && idOf(target) !== from) target.classList.add("is-target");
    scheduleRedraw();
  };
  const up = e => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("keydown", esc, true);
    document.body.classList.remove("crafter-stringing");
    document.querySelectorAll(".crafter-note.is-target").forEach(n => n.classList.remove("is-target"));
    const d = drag;
    drag = null;
    if (!d) return;
    if (!d.moved) { pinMenu(from, pin, onColor); return scheduleRedraw(); }
    const target = noteAt(e.clientX, e.clientY);
    const to = idOf(target);
    if (to && to !== from) addLink(from, to, d.color);
    scheduleRedraw();
  };
  const esc = e => { if (e.key === "Escape") { drag = null; document.body.classList.remove("crafter-stringing"); scheduleRedraw(); } };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("keydown", esc, true);
}

function noteAt(x, y) {
  if (typeof document.elementsFromPoint !== "function") return null;
  return document.elementsFromPoint(x, y).map(el => el.closest?.(".crafter-note")).find(Boolean) ?? null;
}

/* ───────── 연결 ───────── */

export function addLink(a, b, color) {
  if (links.some(l => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return;
  links.push({ id: newId(), a, b, color: color || STRING_COLORS[0] });
  saveLinks();
  scheduleRedraw();
}

export function removeLink(id) {
  links = links.filter(l => l.id !== id);
  saveLinks();
  scheduleRedraw();
}

/** 메모를 지우면 그 메모에 걸린 실도 걷는다 */
export function removeLinksFor(noteId) {
  const before = links.length;
  links = links.filter(l => l.a !== noteId && l.b !== noteId);
  if (links.length !== before) saveLinks();
  scheduleRedraw();
}

export const linkCount = noteId => links.filter(l => l.a === noteId || l.b === noteId).length;

/* ───────── 메뉴 ───────── */

function popMenu(html, x, y) {
  document.querySelector(".crafter-note-menu")?.remove();
  const m = document.createElement("div");
  m.className = "crafter-note-menu";
  m.innerHTML = html;
  document.body.append(m);
  m.style.left = `${Math.min(window.innerWidth - 200, x)}px`;
  m.style.top = `${Math.min(window.innerHeight - 160, y)}px`;
  const close = () => { m.remove(); document.removeEventListener("mousedown", outside, true); };
  const outside = ev => { if (!ev.target.closest(".crafter-note-menu")) close(); };
  setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
  return { m, close };
}

const swatches = (list, cur, attr) => `<div class="crafter-note-menu__colors">${list.map(c =>
  `<button type="button" ${attr}="${c}" style="--sw:${c}" class="${cur === c ? "is-on" : ""}" aria-label="${c}"></button>`).join("")}</div>`;

function pinMenu(noteId, pin, onColor) {
  const cur = pin.style.getPropertyValue("--pin").trim();
  const r = pin.getBoundingClientRect();
  const n = linkCount(noteId);
  const { m, close } = popMenu(`<div class="crafter-note-menu__label">압정 색</div>${swatches(PIN_COLORS, cur, "data-pin")}
    <div class="crafter-note-menu__label">압정을 끌어 다른 메모에 놓으면 실로 이어져요</div>
    ${n ? `<button type="button" data-unlink class="is-danger"><i class="fa-solid fa-scissors"></i> 이 메모의 실 모두 끊기 (${n})</button>` : ""}`, r.left - 80, r.bottom + 6);
  m.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.pin) { setPinColor(noteId, b.dataset.pin); onColor?.(b.dataset.pin); }
    else if (b.hasAttribute("data-unlink")) removeLinksFor(noteId);
    close();
  });
}

function stringMenu(linkId, x, y) {
  const l = links.find(k => k.id === linkId);
  if (!l) return;
  const { m, close } = popMenu(`<div class="crafter-note-menu__label">실 색</div>${swatches(STRING_COLORS, l.color, "data-string")}
    <button type="button" data-cut class="is-danger"><i class="fa-solid fa-scissors"></i> 실 끊기</button>`, x - 90, y + 8);
  m.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.string) {
      l.color = b.dataset.string;
      game.settings.set(MODULE_ID, LAST, l.color);   // 다음 실도 이 색으로
      saveLinks();
      scheduleRedraw();
    } else if (b.hasAttribute("data-cut")) removeLink(linkId);
    close();
  });
}

export function clearStrings() {
  svg?.remove();
  svg = null;
  bodyObserver?.disconnect();
}
