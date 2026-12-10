import { colorName } from "../../ui/string-art.mjs";
import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board } from "./board.mjs";

/**
 * 포인터 불빛: 보드 위 한 곳을 모두에게 가리킨다.
 *  - 휠 클릭(가운데 버튼)을 끌지 않고 떼면 그 자리에 불빛이 번쩍.
 *  - Q 키: 짧게 누르면 커서 자리에 불빛, 누르고 있으면 레이저처럼 커서를 따라다님.
 *  - '포인터' 버튼을 켜면 왼쪽 클릭만으로도 불빛, 누른 채 끌면 레이저.
 *  - 색은 사람마다 이 컴퓨터에 저장(기본은 Foundry 사용자 색).
 */

const COLOR_KEY = "crafter-core.boardPointerColor";
const COLORS = ["#FF4D4D", "#FFB020", "#FFE84D", "#4DFF88", "#4DD2FF", "#B36BFF", "#FF66C4", "#FFFFFF"];
const myColor = () => localStorage.getItem(COLOR_KEY) || game.user.color?.css || String(game.user.color ?? "") || COLORS[4];
const setColor = c => localStorage.setItem(COLOR_KEY, c);

let mode = false;
let last = null;           // 마지막 커서(client 좌표)
let laser = null;          // 내 레이저 {pts, from}
let qDown = 0, qTimer = 0;
const remote = new Map();  // userId → {pts, color, name, t}
let boundWin = null;

function layer() {
  const stage = board.stage;
  if (!stage) return null;
  let el = stage.querySelector(".cb-pointers");
  if (!el) {
    el = board.doc().createElement("div");
    el.className = "cb-pointers";
    el.innerHTML = `<svg class="cb-lasers" viewBox="0 0 2400 1440" width="2400" height="1440"></svg>`;
    stage.append(el);
  }
  return el;
}

/** 불빛 한 번: 반짝이는 점 + 퍼지는 고리 + 이름 */
function flash(x, y, color, name) {
  const l = layer();
  if (!l) return;
  const el = board.doc().createElement("div");
  el.className = "cb-ping";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.setProperty("--pc", color);
  el.innerHTML = `<i></i><i></i><i></i><b></b>${name ? `<span>${esc(name)}</span>` : ""}`;
  l.append(el);
  setTimeout(() => el.remove(), 2200);
}

function ping(clientX, clientY) {
  const p = board.toStage(clientX, clientY);
  const color = myColor();
  flash(p.x, p.y, color, "");
  board.live({ op: "point", x: Math.round(p.x), y: Math.round(p.y), color, name: game.user.name }, true);
}

/* ───────── 레이저 ───────── */

function laserStart(clientX, clientY) {
  const p = board.toStage(clientX, clientY);
  laser = { pts: [[p.x, p.y]], sent: 0 };
  drawLasers();
}
function laserMove(clientX, clientY) {
  if (!laser) return;
  const p = board.toStage(clientX, clientY);
  laser.pts.push([p.x, p.y]);
  if (laser.pts.length > 14) laser.pts.shift();
  const now = Date.now();
  if (now - laser.sent > 50) { laser.sent = now; board.live({ op: "laser", pts: laser.pts.map(q => q.map(Math.round)), color: myColor(), name: game.user.name }); }
  drawLasers();
}
function laserEnd() {
  if (!laser) return;
  laser = null;
  board.live({ op: "laserEnd" }, true);
  drawLasers();
}

function drawLasers() {
  const svg = layer()?.querySelector(".cb-lasers");
  if (!svg) return;
  const one = (pts, color, name, id) => {
    if (!pts?.length) return "";
    const [x, y] = pts[pts.length - 1];
    const d = pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(0)},${q[1].toFixed(0)}`).join(" ");
    return `<g class="cb-laser" style="--pc:${esc(color)}">
      <path d="${d}" class="cb-laser__trail"/><circle cx="${x}" cy="${y}" r="16" class="cb-laser__halo"/><circle cx="${x}" cy="${y}" r="6" class="cb-laser__dot"/>
      ${name ? `<text x="${x + 18}" y="${y - 14}" class="cb-laser__name">${esc(name)}</text>` : ""}</g>`;
  };
  const now = Date.now();
  let html = laser ? one(laser.pts, myColor(), "", "me") : "";
  for (const [uid, r] of remote) { if (now - r.t > 1500) remote.delete(uid); else html += one(r.pts, r.color, r.name, uid); }
  svg.innerHTML = html;
}

function onLive(p, senderId) {
  if (p.op === "point") flash(p.x, p.y, p.color, p.name);
  else if (p.op === "laser") { remote.set(senderId, { pts: p.pts, color: p.color, name: p.name, t: Date.now() }); drawLasers(); }
  else if (p.op === "laserEnd" || p.op === "bye") { remote.delete(senderId); drawLasers(); }
}

/* ───────── 입력 ───────── */

const typing = doc => {
  const a = doc.activeElement;
  return a && (a.matches?.("input, textarea, select, [contenteditable], prose-mirror") || a.closest?.("[contenteditable]"));
};
const overBoard = () => {
  const vp = board.root?.querySelector(".cb-viewport");
  if (!vp || !last) return false;
  const r = vp.getBoundingClientRect();
  return last.x >= r.left && last.x <= r.right && last.y >= r.top && last.y <= r.bottom && !board.root.querySelector(".cb-modal, .cb-overlay");
};

function onKeyDown(ev) {
  if (ev.code !== "KeyQ" || ev.ctrlKey || ev.metaKey || ev.altKey || !board.root?.isConnected) return;
  if (typing(board.doc()) || !overBoard()) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (ev.repeat || qDown) return;
  qDown = Date.now();
  // 0.18초 넘게 누르고 있으면 레이저, 그 전에 떼면 불빛 한 번
  qTimer = setTimeout(() => { if (qDown && last) laserStart(last.x, last.y); }, 180);
}
function onKeyUp(ev) {
  if (ev.code !== "KeyQ" || !qDown) return;
  clearTimeout(qTimer);
  const held = Date.now() - qDown;
  qDown = 0;
  if (laser) laserEnd();
  else if (held < 400 && last) ping(last.x, last.y);
}
function onMove(ev) {
  last = { x: ev.clientX, y: ev.clientY };
  if (laser && (qDown || mode)) laserMove(ev.clientX, ev.clientY);
}

function bind() {
  const w = board.win();
  if (boundWin === w) return;
  if (boundWin) { boundWin.removeEventListener("keydown", onKeyDown, true); boundWin.removeEventListener("keyup", onKeyUp, true); boundWin.removeEventListener("pointermove", onMove, true); }
  boundWin = w;
  w.addEventListener("keydown", onKeyDown, true);
  w.addEventListener("keyup", onKeyUp, true);
  w.addEventListener("pointermove", onMove, true);
}

function capturePointer(ev) {
  // 휠 클릭: 끌지 않고 떼면 불빛. 끌면 원래대로 화면 이동
  if (ev.button === 1) {
    const w = board.win(), x0 = ev.clientX, y0 = ev.clientY;
    const up = e => { w.removeEventListener("pointerup", up); if (Math.hypot(e.clientX - x0, e.clientY - y0) < 5) ping(e.clientX, e.clientY); };
    w.addEventListener("pointerup", up);
    ev.preventDefault();   // 브라우저 자동 스크롤 막기
    return false;
  }
  if (!mode || ev.button !== 0 || ev.target.closest(".cb-pointerbar")) return false;
  ev.preventDefault();
  const w = board.win(), x0 = ev.clientX, y0 = ev.clientY;
  let dragging = false;
  const move = e => {
    if (!dragging && Math.hypot(e.clientX - x0, e.clientY - y0) > 6) { dragging = true; laserStart(x0, y0); }
  };
  const up = e => {
    w.removeEventListener("pointermove", move);
    w.removeEventListener("pointerup", up);
    if (dragging) laserEnd(); else ping(e.clientX, e.clientY);
  };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", up);
  return true;
}

/* ───────── 도구 줄 ───────── */

function setMode(on) {
  if (on && !mode) board.toolOn("pointer");
  mode = on;
  const root = board.root;
  if (!root) return;
  root.classList.toggle("is-pointing", mode);
  root.querySelector("[data-pointer-toggle]")?.classList.toggle("is-on", mode);
  let bar = root.querySelector(".cb-pointerbar");
  if (!mode) { bar?.remove(); return; }
  if (!bar) {
    bar = board.doc().createElement("div");
    bar.className = "cb-pointerbar cb-inkbar";
    root.querySelector(".crafter-board")?.append(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.pc) { setColor(b.dataset.pc); setMode(true); }
      else if (b.hasAttribute("data-done")) setMode(false);
    });
    bar.addEventListener("input", ev => {
      if (!ev.target.matches("[data-pc-custom]")) return;
      setColor(ev.target.value);
      ev.target.parentElement.style.setProperty("--swc", ev.target.value);
      bar.querySelectorAll("[data-pc]").forEach(x => x.classList.remove("is-on"));
    });
  }
  const cur = myColor();
  const custom = !COLORS.includes(cur);
  bar.innerHTML = `<span class="cb-inkbar__label"><i class="fa-solid fa-location-crosshairs"></i> 포인터</span>
    ${COLORS.map(c => `<button type="button" data-pc="${c}" style="--sw:${c}" class="cb-inkbar__color ${c === cur ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}
    <label class="cb-stampbar__color is-custom ${custom ? "is-on" : ""}" title="불빛 색 직접 고르기" ${custom ? `style="--swc:${esc(cur)}"` : ""}><input type="color" data-pc-custom value="${/^#[0-9a-f]{6}$/i.test(cur) ? cur : "#4dd2ff"}"></label>
    <span class="cb-inkbar__sep"></span>
    <span class="cb-pointerbar__hint">클릭: 불빛 · 끌기: 레이저 · 언제든 <kbd>휠 클릭</kbd> 또는 <kbd>Q</kbd> (누르고 있으면 레이저)</span>
    <button type="button" data-done class="is-primary">끄기</button>`;
}

board.onLive(onLive);

registerBoardPart({
  id: "pointer",
  toolOff: () => { if (mode) setMode(false); },
  render: () => { bind(); layer(); },
  capturePointer,
  toolbar: () => `<button type="button" data-pointer-toggle title="포인터 불빛 (휠 클릭 또는 Q 키로도)"><i class="fa-solid fa-location-crosshairs"></i> 포인터</button>`,
  onToolbar: b => { if (b.hasAttribute("data-pointer-toggle")) setMode(!mode); },
  onClose: () => { mode = false; laser = null; remote.clear(); qDown = 0; }
});
