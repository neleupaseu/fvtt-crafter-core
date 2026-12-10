import { MODULE_ID } from "../constants.mjs";
import { esc, whenReady, confirmBox, briefInfo } from "../ui/overlay.mjs";
import { colorName } from "../ui/string-art.mjs";
import { addDismiss } from "../ui/dismiss.mjs";
import { registerToolEntry, refreshToolsButton } from "./tools-menu.mjs";
import { registerStore, getItems, storeHook, batchItems, upsertItem, newId } from "../net/world-store.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { setCanvasDrop } from "./canvas-drop.mjs";

/**
 * 메인 화면 그리기·포인터: Foundry 캔버스(장면) 위에 마커로 긋고, 불빛·레이저로 가리킨다.
 *  - 도크 '도구' 메뉴의 '그리기' · '포인터'로 켠다. 둘 중 하나만 켜지고, Esc로 끈다.
 *  - 선은 장면마다 따로 저장된다(장면 좌표라서 화면을 옮기거나 확대해도 제자리에 붙어 있다).
 *  - 수사 보드의 그림과는 저장소가 아예 다르다("canvasInk"). 여기서 지워도 보드 그림은 그대로, 보드에서 지워도 여기 그림은 그대로.
 *  - 그리는 중에도 오른쪽 끌기(화면 이동)와 휠(확대)은 Foundry 그대로 쓴다. 왼쪽 클릭만 가로챈다.
 */

const FEATURE = "canvasInk";
const STORE = "canvasInk";
const INK = ["#1d1d1d", "#f5f5f0", "#e53935", "#ffb020", "#43a047", "#1e88e5", "#8e24aa"];
const POINTER = ["#FF4D4D", "#FFB020", "#FFE84D", "#4DFF88", "#4DD2FF", "#B36BFF", "#FF66C4", "#FFFFFF"];
const WIDTHS = { thin: 3, mid: 6, bold: 12 };   // 화면 픽셀(그을 때 배율로 나눠 장면 단위로 저장)
const PEN_KEY = `${MODULE_ID}.canvasInkPen`, POINT_KEY = `${MODULE_ID}.boardPointerColor`;

let mode = null;            // null | "pen" | "eraser" | "pointer"
let pen = { color: INK[2], w: "mid" };
try { Object.assign(pen, JSON.parse(localStorage.getItem(PEN_KEY) || "{}")); } catch { /* 처음 */ }
const savePen = () => localStorage.setItem(PEN_KEY, JSON.stringify(pen));
const pointColor = () => localStorage.getItem(POINT_KEY) || game.user.color?.css || String(game.user.color ?? "") || POINTER[4];

let root = null, bar = null, dismiss = null, tickerOn = false;
let current = null, laser = null;
const remoteInk = new Map();   // userId → {pts, color, w, t}
const remoteLaser = new Map(); // userId → {pts, color, name, t}
const pings = new Set();       // {x, y, el}
let matKey = "";

const ready = () => !!globalThis.canvas?.ready && !!canvas.scene && !!canvas.stage;
const sceneId = () => canvas?.scene?.id ?? null;
const strokes = () => getItems(STORE).filter(i => i.kind === "stroke" && i.scene === sceneId()).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
const mayRemove = s => game.user.isGM || s.owner === game.user.id;

/* ───────── 좌표 ───────── */

function matrix() {
  const m = canvas.stage.worldTransform;
  const r = canvas.app?.view?.getBoundingClientRect?.() ?? { left: 0, top: 0 };
  return { a: m.a, b: m.b, c: m.c, d: m.d, tx: m.tx + r.left, ty: m.ty + r.top };
}
const scale = () => Math.hypot(canvas.stage.worldTransform.a, canvas.stage.worldTransform.b) || 1;
function toWorld(cx, cy) {
  const { a, b, c, d, tx, ty } = matrix();
  const det = a * d - b * c || 1;
  const x = cx - tx, y = cy - ty;
  return { x: (d * x - c * y) / det, y: (a * y - b * x) / det };
}
function toScreen(x, y) {
  const { a, b, c, d, tx, ty } = matrix();
  return { x: a * x + c * y + tx, y: b * x + d * y + ty };
}

/* ───────── 화면 ───────── */

function mount() {
  if (root?.isConnected) return root;
  root = document.createElement("div");
  root.id = "crafter-canvas-ink";
  root.className = "cc-cink";
  root.innerHTML = `<svg class="cc-cink__svg"><g class="cc-cink__world"><g data-saved></g><g data-live></g></g><g class="cc-cink__lasers"></g></svg><div class="cc-cink__pings"></div>`;
  const board = document.getElementById("board");
  if (board) board.after(root); else document.body.prepend(root);
  if (!tickerOn && canvas?.app?.ticker) { canvas.app.ticker.add(sync); tickerOn = true; }
  return root;
}

/** 화면 이동·확대를 따라간다 (바뀐 때만 고친다) */
function sync() {
  if (!root?.isConnected || !ready()) return;
  const m = matrix();
  const key = [m.a, m.b, m.c, m.d, m.tx, m.ty].map(v => v.toFixed(3)).join(",");
  if (key === matKey) return;
  matKey = key;
  root.querySelector(".cc-cink__world").setAttribute("transform", `matrix(${key})`);
  for (const p of pings) placePing(p);
  drawLasers();
}

const pathOf = pts => {
  if (!pts?.length) return "";
  let d = `M${pts[0]},${pts[1]}`;
  for (let i = 2; i < pts.length - 2; i += 2) d += ` Q${pts[i]},${pts[i + 1]} ${(pts[i] + pts[i + 2]) / 2},${(pts[i + 1] + pts[i + 3]) / 2}`;
  d += pts.length > 2 ? ` L${pts[pts.length - 2]},${pts[pts.length - 1]}` : " l0.1,0";
  return d;
};
const line = (s, attrs = "") => `<path ${attrs} d="${pathOf(s.pts)}" class="cc-cink__stroke" style="stroke:${esc(s.color)};stroke-width:${Number(s.w) || 6}"/>`;

function drawSaved() {
  if (!ready() || !isOn()) { root?.querySelector("[data-saved]")?.replaceChildren(); return; }
  mount();
  const list = strokes();
  const g = root.querySelector("[data-saved]");
  const key = sceneId() + "|" + list.map(s => `${s.id}:${s.updatedAt ?? 0}`).join(",");
  if (g._key === key) return;
  g._key = key;
  g.innerHTML = list.map(s => line(s, `data-stroke="${s.id}"`)).join("");
  matKey = "";
  sync();
}
function drawLive() {
  if (!root) return;
  const now = Date.now();
  let html = "";
  for (const [uid, r] of remoteInk) { if (now - r.t > 5000) remoteInk.delete(uid); else html += line(r, `data-live="1"`); }
  if (current) html += line(current);
  root.querySelector("[data-live]").innerHTML = html;
}

/* ───────── 그리기 ───────── */

function slim(pts, eps) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    let far = -1, best = eps;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i * 2] - dx * pts[i * 2 + 1] + bx * ay - by * ax) / len;
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  return out;
}
const rnd = v => Math.round(v * 10) / 10;

function penDown(ev) {
  const k = scale();
  const p = toWorld(ev.clientX, ev.clientY);
  current = { pts: [rnd(p.x), rnd(p.y)], color: pen.color, w: rnd((WIDTHS[pen.w] ?? 6) / k) };
  let last = 0;
  drawLive();
  const move = e => {
    const q = toWorld(e.clientX, e.clientY);
    const n = current.pts.length;
    if (Math.hypot(q.x - current.pts[n - 2], q.y - current.pts[n - 1]) * k < 3) return;
    current.pts.push(rnd(q.x), rnd(q.y));
    const now = Date.now();
    if (now - last > 60) { last = now; live({ op: "ink", pts: current.pts.slice(-400), color: current.color, w: current.w }); }
    drawLive();
  };
  const end = e => {
    e?.stopPropagation();
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", end, true);
    window.removeEventListener("pointercancel", end, true);
    const s = current;
    current = null;
    live({ op: "inkEnd" });
    if (s && s.pts.length >= 2) {
      const item = { id: newId(), kind: "stroke", scene: sceneId(), pts: slim(s.pts, 1.2 / k).slice(0, 1200), color: s.color, w: s.w, owner: game.user.id, createdAt: Date.now() };
      // 저장이 돌아오기 전까지는 긋던 모양 그대로 둔다
      remoteInk.set("me", { ...item, t: Date.now() });
      upsertItem(STORE, item).finally(() => { remoteInk.delete("me"); drawLive(); });
    }
    drawLive();
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);
}

/* 지우개: 커서가 지나간 길과 선 사이 거리를 장면 좌표로 잰다(빠르게 문질러도 사이를 채워 본다) */
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
function hit(s, x, y, r) {
  const p = s.pts ?? [];
  const reach = r + (Number(s.w) || 6) / 2;
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 2; i < p.length; i += 2) if (segDist(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) <= reach) return true;
  return false;
}
function eraseDown(ev) {
  const list = strokes().filter(mayRemove);
  const gone = new Set();
  const r = 10 / scale();
  let last = toWorld(ev.clientX, ev.clientY);
  const at = q => {
    for (const s of list) if (!gone.has(s.id) && hit(s, q.x, q.y, r)) {
      gone.add(s.id);
      root?.querySelector(`[data-stroke="${s.id}"]`)?.classList.add("is-erased");
    }
  };
  at(last);
  const move = e => {
    const q = toWorld(e.clientX, e.clientY);
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - last.x, q.y - last.y) * scale() / 4));
    for (let i = 1; i <= n; i++) at({ x: last.x + (q.x - last.x) * i / n, y: last.y + (q.y - last.y) * i / n });
    last = q;
  };
  const end = e => {
    e?.stopPropagation();
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", end, true);
    window.removeEventListener("pointercancel", end, true);
    if (gone.size) batchItems(STORE, [...gone].map(id => ({ op: "remove", id })));
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);
}

/** 빗자루: GM은 이 장면의 선을 모두, 플레이어는 자기 선만. 수사 보드 그림은 건드리지 않는다. */
async function clearScene(quick = false) {
  const all = strokes();
  const mine = game.user.isGM ? all : all.filter(s => s.owner === game.user.id);
  if (!mine.length) return ui.notifications.info(game.user.isGM ? "이 장면에 지울 그림이 없어요." : "이 장면에 지울 내 그림이 없어요.");
  if (!quick && !await confirmBox({ title: "메인 화면 그림 지우기", icon: "fa-solid fa-broom", confirmLabel: "지우기", danger: true,
    text: `${game.user.isGM ? "이 장면에 그린 선을 모두" : "이 장면에 내가 그린 선을 모두"} 지울까요? (${mine.length}개)`,
    hint: "수사 보드의 그림은 그대로 남아요." })) return;
  await batchItems(STORE, mine.map(s => ({ op: "remove", id: s.id })));
  briefInfo(`그림 ${mine.length}개를 지웠어요.`);
}

/* ───────── 포인터 ───────── */

function placePing(p) {
  const s = toScreen(p.x, p.y);
  p.el.style.left = `${s.x}px`;
  p.el.style.top = `${s.y}px`;
}
function flash(x, y, color, name) {
  if (!ready()) return;
  mount();
  const el = document.createElement("div");
  el.className = "cb-ping";
  el.style.setProperty("--pc", color);
  el.innerHTML = `<i></i><i></i><i></i><b></b>${name ? `<span>${esc(name)}</span>` : ""}`;
  const p = { x, y, el };
  placePing(p);
  root.querySelector(".cc-cink__pings").append(el);
  pings.add(p);
  setTimeout(() => { el.remove(); pings.delete(p); }, 2200);
}
function drawLasers() {
  const g = root?.querySelector(".cc-cink__lasers");
  if (!g) return;
  const one = (pts, color, name) => {
    if (!pts?.length) return "";
    const sp = pts.map(q => toScreen(q[0], q[1]));
    const { x, y } = sp[sp.length - 1];
    const d = sp.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(0)},${q.y.toFixed(0)}`).join(" ");
    return `<g class="cb-laser" style="--pc:${esc(color)}"><path d="${d}" class="cb-laser__trail"/><circle cx="${x}" cy="${y}" r="16" class="cb-laser__halo"/><circle cx="${x}" cy="${y}" r="6" class="cb-laser__dot"/>
      ${name ? `<text x="${x + 18}" y="${y - 14}" class="cb-laser__name">${esc(name)}</text>` : ""}</g>`;
  };
  const now = Date.now();
  let html = laser ? one(laser.pts, pointColor(), "") : "";
  for (const [uid, r] of remoteLaser) { if (now - r.t > 1500) remoteLaser.delete(uid); else html += one(r.pts, r.color, r.name); }
  g.innerHTML = html;
}
function pointDown(ev) {
  const sx = ev.clientX, sy = ev.clientY;
  let dragging = false;
  const move = e => {
    if (!dragging && Math.hypot(e.clientX - sx, e.clientY - sy) < 6) return;
    if (!dragging) { dragging = true; laser = { pts: [], sent: 0 }; }
    const q = toWorld(e.clientX, e.clientY);
    laser.pts.push([rnd(q.x), rnd(q.y)]);
    if (laser.pts.length > 14) laser.pts.shift();
    const now = Date.now();
    if (now - laser.sent > 50) { laser.sent = now; live({ op: "laser", pts: laser.pts, color: pointColor(), name: game.user.name }); }
    drawLasers();
  };
  const up = e => {
    e?.stopPropagation();
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    if (dragging) { laser = null; live({ op: "laserEnd" }); drawLasers(); return; }
    const p = toWorld(e.clientX, e.clientY);
    flash(p.x, p.y, pointColor(), "");
    live({ op: "point", x: rnd(p.x), y: rnd(p.y), color: pointColor(), name: game.user.name });
  };
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
}

/* ───────── 실시간 ───────── */

function live(p) { if (sceneId()) emitSocket("canvasInkLive", { ...p, scene: sceneId() }, { local: false }); }
function onLive(p, { senderId }) {
  if (!isOn() || p.scene !== sceneId()) return;
  mount();
  if (p.op === "ink") { remoteInk.set(senderId, { pts: p.pts ?? [], color: p.color, w: p.w, t: Date.now() }); drawLive(); }
  else if (p.op === "inkEnd") { remoteInk.delete(senderId); drawLive(); }
  else if (p.op === "point") flash(p.x, p.y, p.color, p.name);
  else if (p.op === "laser") { remoteLaser.set(senderId, { pts: p.pts, color: p.color, name: p.name, t: Date.now() }); drawLasers(); }
  else if (p.op === "laserEnd") { remoteLaser.delete(senderId); drawLasers(); }
}

/* ───────── 입력: 캔버스 위 왼쪽 클릭만 가로챈다 ───────── */

function onPointerDown(ev) {
  if (!mode || ev.button !== 0 || !ready() || ev.target !== canvas.app?.view) return;
  ev.preventDefault();
  ev.stopPropagation();
  ev.stopImmediatePropagation();
  if (mode === "pen") penDown(ev);
  else if (mode === "eraser") eraseDown(ev);
  else if (mode === "pointer") pointDown(ev);
}

/* ───────── 도구 줄 ───────── */

export function setMode(next) {
  if (next && !ready()) return ui.notifications.warn("장면이 열려 있을 때만 쓸 수 있어요.");
  mode = next;
  document.body.classList.toggle("cc-cink-on", !!mode);
  document.body.dataset.ccCink = mode ?? "";
  if (!mode) { bar?.remove(); bar = null; dismiss?.remove(); dismiss = null; return; }
  mount();
  dismiss ??= addDismiss({ active: () => !!mode, close: () => setMode(null) });
  dismiss.touch();
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "cc-cinkbar cc-ui";
    bar.setAttribute("role", "toolbar");
    document.body.append(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.ink) { pen.color = b.dataset.ink; savePen(); setMode("pen"); }
      else if (b.dataset.width) { pen.w = b.dataset.width; savePen(); setMode("pen"); }
      else if (b.hasAttribute("data-eraser")) setMode(mode === "eraser" ? "pen" : "eraser");
      else if (b.hasAttribute("data-clear")) clearScene(ev.shiftKey);
      else if (b.dataset.pc) { localStorage.setItem(POINT_KEY, b.dataset.pc); setMode("pointer"); }
      else if (b.hasAttribute("data-done")) setMode(null);
    });
    bar.addEventListener("change", ev => {
      if (ev.target.matches("[data-ink-custom]")) { pen.color = ev.target.value; savePen(); setMode("pen"); }
      else if (ev.target.matches("[data-pc-custom]")) { localStorage.setItem(POINT_KEY, ev.target.value); setMode("pointer"); }
    });
  }
  if (mode === "pointer") {
    const cur = pointColor(), custom = !POINTER.includes(cur);
    bar.innerHTML = `<span class="cc-cinkbar__label"><i class="fa-solid fa-location-crosshairs"></i> 포인터</span>
      ${POINTER.map(c => `<button type="button" data-pc="${c}" style="--sw:${c}" class="cc-cinkbar__color ${c === cur ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}
      <label class="cc-cinkbar__color is-custom ${custom ? "is-on" : ""}" title="불빛 색 직접 고르기" style="--sw:${esc(custom ? cur : "transparent")}"><input type="color" data-pc-custom value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : "#4dd2ff"}"></label>
      <span class="cc-cinkbar__sep"></span>
      <span class="cc-cinkbar__hint">클릭: 불빛 · 끌기: 레이저 · <kbd>Esc</kbd> 끄기</span>
      <button type="button" data-done class="is-primary">끄기</button>`;
    return;
  }
  const custom = !INK.includes(pen.color);
  bar.innerHTML = `<span class="cc-cinkbar__label"><i class="fa-solid fa-pen"></i> 그리기</span>
    ${INK.map(c => `<button type="button" data-ink="${c}" style="--sw:${c}" class="cc-cinkbar__color ${mode === "pen" && pen.color === c ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}
    <label class="cc-cinkbar__color is-custom ${custom && mode === "pen" ? "is-on" : ""}" title="색 직접 고르기" style="--sw:${esc(custom ? pen.color : "transparent")}"><input type="color" data-ink-custom value="${/^#[0-9a-f]{6}$/i.test(pen.color) ? pen.color : "#e53935"}"></label>
    <span class="cc-cinkbar__sep"></span>
    ${Object.entries({ thin: "가늘게", mid: "보통", bold: "굵게" }).map(([k, l]) =>
      `<button type="button" data-width="${k}" class="${pen.w === k && mode === "pen" ? "is-on" : ""}" title="${l}" aria-label="${l}"><i style="--bw:${WIDTHS[k] / 2 + 3}px"></i></button>`).join("")}
    <span class="cc-cinkbar__sep"></span>
    <button type="button" data-eraser class="${mode === "eraser" ? "is-on" : ""}" title="지우개: 선을 문지르면 지워요" aria-label="지우개"><i class="fa-solid fa-eraser"></i></button>
    <button type="button" data-clear title="${game.user.isGM ? "이 장면의 그림 모두 지우기" : "이 장면의 내 그림 지우기"} (수사 보드 그림은 그대로) · Shift: 묻지 않고" aria-label="그림 지우기"><i class="fa-solid fa-broom"></i></button>
    <span class="cc-cinkbar__hint">오른쪽 끌기·휠은 화면 이동 · <kbd>Esc</kbd> 끄기</span>
    <button type="button" data-done class="is-primary">끄기</button>`;
}

let enabled = false;
const isOn = () => enabled;

export const canvasInkFeature = {
  setup() {
    registerStore(STORE, {
      canWrite: (user, op, item, prev) => user.isGM || (op === "remove" ? prev?.owner === user.id : (!prev || prev.owner === user.id) && item?.owner === user.id)
    });
    registerToolEntry({ feature: FEATURE, icon: "fa-solid fa-pen", title: "그리기", sub: "지금 장면 위에 마커로 (수사 보드와 따로)", open: () => setMode(mode === "pen" || mode === "eraser" ? null : "pen") });
    registerToolEntry({ feature: FEATURE, icon: "fa-solid fa-location-crosshairs", title: "포인터", sub: "클릭하면 불빛, 끌면 레이저", open: () => setMode(mode === "pointer" ? null : "pointer") });
    Hooks.on(storeHook(STORE), () => drawSaved());
    Hooks.on("canvasReady", () => { if (!isOn()) return; remoteInk.clear(); remoteLaser.clear(); drawSaved(); drawLive(); drawLasers(); if (mode && !ready()) setMode(null); });
    Hooks.on("canvasTearDown", () => { if (mode) setMode(null); });
    onSocket("canvasInkLive", onLive);
    window.addEventListener("pointerdown", onPointerDown, true);
  },
  enable() { enabled = true; setCanvasDrop(true); whenReady(() => { refreshToolsButton(); drawSaved(); }); },
  disable() { enabled = false; setCanvasDrop(false); whenReady(() => { setMode(null); root?.remove(); root = null; refreshToolsButton(); }); }
};
