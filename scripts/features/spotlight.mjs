import { addDismiss } from "../ui/dismiss.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { esc, dockSlot, cleanupDock, whenReady, bindMenuKeys } from "../ui/overlay.mjs";

/**
 * 캐릭터 강조 (비주얼 노벨 연출).
 * 보이스로 대사할 때 내 캐릭터 그림을 크게 띄우고 배경을 살짝 어둡게 한다. 채팅과는 무관하게 직접 켜고 끈다.
 * 켜는 법: 도크 '연출' 버튼, 내 토큰을 Alt+클릭, 단축키 Alt+V.
 */
const FEATURE = "spotlight";
const opts = () => getFeatureState(FEATURE).options;
const MAX = 3;
const shown = new Map();   // key → { el, slot, at }
let hideTimers = new Map();

export const spotlightFeature = {
  setup() {
    onSocket("spotlight", p => {
      if (!isEnabled(FEATURE)) return;
      if (p.op === "on") show(p);
      else if (p.op === "off") hide(p.key);
      else if (p.op === "clear") [...shown.keys()].forEach(hide);
    });
  },
  enable() {
    whenReady(() => { mountButton(); document.addEventListener("pointerdown", onCanvasClick, true); });
    dismiss ??= addDismiss({ active: () => isEnabled(FEATURE) && shown.size > 0, close: dismissAll });
  },
  update() { applyDim(); },
  disable() {
    document.removeEventListener("pointerdown", onCanvasClick, true);
    [...shown.keys()].forEach(k => hide(k, true));
    document.getElementById("crafter-stage")?.remove();
    document.getElementById("crafter-stage-btn")?.closest(".crafter-dock__item")?.remove();
    closeMenu();
    cleanupDock();
  }
};

/* ═══════════════ 켜고 끄기 ═══════════════ */

function imageOf(actor, token) {
  const tokenImg = token?.document?.texture?.src ?? token?.texture?.src ?? actor?.prototypeToken?.texture?.src;
  return opts().useToken ? (tokenImg || actor?.img) : (actor?.img && !actor.img.includes("mystery-man") ? actor.img : tokenImg || actor?.img);
}

/** 캐릭터 강조를 켜거나(이미 켜져 있으면) 끈다. */
export function toggleSpotlight(actor, token) {
  if (!actor) return ui.notifications.warn("강조할 캐릭터가 없어요. 캐릭터를 지정하거나 토큰을 골라 주세요.");
  if (!actor.isOwner) return ui.notifications.warn("내 캐릭터만 강조할 수 있어요.");
  const key = `${game.user.id}.${actor.id}`;
  if (shown.has(key)) return emitSocket("spotlight", { op: "off", key });
  const color = game.user.color?.css ?? String(game.user.color ?? "#7aa2f7");
  emitSocket("spotlight", { op: "on", key, img: imageOf(actor, token), name: token?.name ?? actor.name, player: game.user.name, color });
}

/** 단축키용: 내 지정 캐릭터(없으면 선택한 토큰)를 강조 */
export function toggleOwnSpotlight() {
  if (!isEnabled(FEATURE)) return;
  const token = canvas?.tokens?.controlled?.[0];
  const actor = token?.actor ?? game.user.character;
  toggleSpotlight(actor, token?.actor === actor ? token : null);
}

/* Alt+클릭: 마우스가 올라간 토큰 */
function onCanvasClick(ev) {
  if (!ev.altKey || ev.button !== 0 || ev.target?.id !== "board") return;
  const token = canvas?.tokens?.hover;
  if (!token?.actor?.isOwner) return;
  ev.preventDefault();
  ev.stopPropagation();
  toggleSpotlight(token.actor, token);
}

/* ═══════════════ 화면 ═══════════════ */

function stage() {
  let el = document.getElementById("crafter-stage");
  if (!el) {
    el = document.createElement("div");
    el.id = "crafter-stage";
    el.innerHTML = `<div class="crafter-stage__dim"></div>`;
    document.body.append(el);
    applyDim();
  }
  return el;
}

function applyDim() {
  document.getElementById("crafter-stage")?.style.setProperty("--dim", String((opts().dim ?? 45) / 100));
}

function pickSlot() {
  const used = new Set([...shown.values()].map(s => s.slot));
  const pref = opts().side;
  const order = pref === "right" ? ["right", "left", "center"] : pref === "center" ? ["center", "left", "right"] : ["left", "right", "center"];
  return order.find(s => !used.has(s)) ?? order[0];
}

function show(p) {
  dismiss?.touch();
  if (shown.has(p.key)) hide(p.key, true);
  // 자리가 다 찼으면 가장 오래된 사람을 내린다.
  if (shown.size >= MAX) hide([...shown.entries()].sort((a, b) => a[1].at - b[1].at)[0][0]);
  const st = stage();
  const slot = pickSlot();
  const el = document.createElement("figure");
  el.className = `crafter-stage__actor slot-${slot}`;
  el.style.setProperty("--user-color", p.color);
  el.innerHTML = `<img src="${esc(p.img)}" alt="">
    ${opts().nameplate !== false ? `<figcaption class="crafter-stage__plate"><strong>${esc(p.name)}</strong><small>${esc(p.player)}</small></figcaption>` : ""}`;
  st.append(el);
  shown.set(p.key, { el, slot, at: Date.now() });
  st.classList.add("is-on");
  focusNewest();
  requestAnimationFrame(() => el.classList.add("is-in"));
  const sec = opts().autoHide ?? 0;
  clearTimeout(hideTimers.get(p.key));
  if (sec > 0) hideTimers.set(p.key, setTimeout(() => hide(p.key), sec * 1000));
  refreshButton();
}

function hide(key, instant = false) {
  const s = shown.get(key);
  if (!s) return;
  shown.delete(key);
  clearTimeout(hideTimers.get(key));
  hideTimers.delete(key);
  s.el.classList.remove("is-in");
  s.el.classList.add("is-out");
  setTimeout(() => s.el.remove(), instant ? 0 : 450);
  focusNewest();
  if (!shown.size) document.getElementById("crafter-stage")?.classList.remove("is-on");
  refreshButton();
}

/** Esc·바탕 더블클릭: 내가 띄운 강조는 모두에게서 내리고, 다른 사람 것은 내 화면에서만 내린다 */
let dismiss = null;
function dismissAll() {
  const mine = `${game.user.id}.`;
  for (const key of [...shown.keys()]) {
    if (key.startsWith(mine)) emitSocket("spotlight", { op: "off", key });
    else hide(key);
  }
}

/* 가장 최근에 나온 사람이 앞, 나머지는 살짝 어둡고 작게 */
function focusNewest() {
  const newest = [...shown.values()].sort((a, b) => b.at - a.at)[0];
  for (const s of shown.values()) s.el.classList.toggle("is-back", s !== newest);
}

/* ═══════════════ 도크 버튼 ═══════════════ */

function mountButton() {
  if (document.getElementById("crafter-stage-btn")) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-stage-btn" class="crafter-dock-btn" aria-haspopup="true" aria-expanded="false"
      data-tooltip="캐릭터 강조 (Alt+V, 토큰 Alt+클릭)"><i class="fa-solid fa-masks-theater"></i><span>연출</span></button>`;
  const row = dockSlot("row");
  const after = (row.querySelector("#crafter-records-btn") ?? row.querySelector("#crafter-cards-btn"))?.closest(".crafter-dock__item");
  if (after) after.after(item); else row.prepend(item);
  item.querySelector("button").addEventListener("click", toggleMenu);
}

function refreshButton() {
  const mine = [...shown.keys()].some(k => k.startsWith(`${game.user.id}.`));
  document.getElementById("crafter-stage-btn")?.classList.toggle("is-live", mine);
}

function candidates() {
  const list = [];
  const add = (actor, token) => { if (actor?.isOwner && !list.some(x => x.actor.id === actor.id)) list.push({ actor, token }); };
  for (const t of canvas?.tokens?.controlled ?? []) add(t.actor, t);
  add(game.user.character);
  if (game.user.isGM) for (const t of canvas?.tokens?.placeables ?? []) { if (list.length >= 24) break; add(t.actor, t); }
  else for (const a of game.actors ?? []) { if (list.length >= 24) break; if (a.isOwner) add(a); }
  return list;
}

function toggleMenu() {
  if (document.getElementById("crafter-stage-menu")) return closeMenu();
  const list = candidates();
  const btn = document.getElementById("crafter-stage-btn");
  const menu = document.createElement("div");
  menu.id = "crafter-stage-menu";
  menu.className = "crafter-dock-menu crafter-stage-menu";
  const on = a => shown.has(`${game.user.id}.${a.id}`);
  menu.innerHTML = (list.length ? list.map((c, i) => `<button type="button" data-i="${i}" class="${on(c.actor) ? "is-on" : ""}">
      <img src="${esc(imageOf(c.actor, c.token))}" alt=""><span>${esc(c.token?.name ?? c.actor.name)}</span>${on(c.actor) ? `<em>내리기</em>` : ""}</button>`).join("")
    : `<p class="crafter-stage-menu__empty">강조할 캐릭터가 없어요.<br>내 캐릭터를 지정하거나 토큰을 선택해 주세요.</p>`)
    + (game.user.isGM && shown.size ? `<button type="button" data-clear class="crafter-stage-menu__clear"><i class="fa-solid fa-eye-slash"></i><span>모두 내리기</span></button>` : "");
  btn.closest(".crafter-dock__item").append(menu);
  btn.setAttribute("aria-expanded", "true");
  menu.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    closeMenu();
    if (b.dataset.clear != null) return emitSocket("spotlight", { op: "clear" });
    const c = list[Number(b.dataset.i)];
    toggleSpotlight(c.actor, c.token);
  });
  setTimeout(() => document.addEventListener("mousedown", outside), 0);
  menu.setAttribute("role", "menu");
  bindMenuKeys(menu, btn, closeMenu);
}
function outside(ev) { if (!ev.target.closest("#crafter-stage-menu, #crafter-stage-btn")) closeMenu(); }
function closeMenu() {
  document.getElementById("crafter-stage-menu")?.remove();
  document.getElementById("crafter-stage-btn")?.setAttribute("aria-expanded", "false");
  document.removeEventListener("mousedown", outside);
}
