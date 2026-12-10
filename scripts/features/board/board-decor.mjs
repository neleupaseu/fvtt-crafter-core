import { getUserData, setUserData } from "../../net/user-data.mjs";
import { colorName } from "../../ui/string-art.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board } from "./board.mjs";
import { newId } from "../../net/world-store.mjs";
import { getFeatureState } from "../registry.mjs";

/**
 * 수사 보드 꾸미기
 *  - 보드 재질: 코르크 / 화이트보드 / 칠판 / 리본 펠트 보드 / 맨 벽(테이프로 붙임)
 *  - 사건 이름판: 보드 위쪽 가운데 (재질마다 황동 명판·마커 글씨·분필 글씨·리본 이름표·테이프 라벨)
 *  - 그리기: 보드 위에 마커·분필로 동그라미, 화살표, 글씨. 모두에게 보이고, 지우개로 지운다.
 *  - 에셋: modules/crafter-core/assets/board/ 아래 그림 파일이 있으면 그 그림을 쓰고, 없으면 지금처럼 그린다.
 * 설정은 보드 저장소의 "board-config" 항목 하나에 모은다(서류함 칸 수도 여기).
 */

export const SURFACES = {
  cork: { label: "코르크 보드", icon: "fa-solid fa-border-all", ink: ["#1d1d1d", "#c0392b", "#1f5fae", "#1e7a45"] },
  whiteboard: { label: "화이트보드", icon: "fa-solid fa-chalkboard", ink: ["#1d1d1d", "#d03030", "#2563c9", "#1f8a4c"] },
  chalk: { label: "칠판", icon: "fa-solid fa-chalkboard-user", ink: ["#f1f1ea", "#f4d35e", "#f2a3b3", "#9fd3f0"] },
  felt: { label: "리본 펠트 보드", icon: "fa-solid fa-table-cells", ink: ["#f1f1ea", "#f4d35e", "#e07a7a", "#a8d5a2"] },
  wall: { label: "맨 벽 (테이프)", icon: "fa-solid fa-paint-roller", ink: ["#1d1d1d", "#c0392b", "#1f5fae", "#6b4a2a"] }
};
const WIDTHS = { thin: 4, mid: 8, bold: 14 };

const config = () => board.config();
const saveConfig = patch => board.saveConfig(patch);
const surface = () => SURFACES[config().surface] ? config().surface : "cork";

let mode = null;            // null | "pen" | "eraser"
let pen = { color: null, w: "mid", custom: false };
/* 내 팔레트: 헥스 코드나 색 고르기로 만든 색을 8개까지 모아 둔다 (사용자별 저장) */
const PALETTE_KEY = "boardInkPalette", PALETTE_MAX = 8;
const HEX = /^#[0-9a-f]{6}$/i;
const myPalette = () => (getUserData(game.user, PALETTE_KEY) ?? []).filter(c => HEX.test(c)).slice(0, PALETTE_MAX);
const normHex = v => { let h = String(v ?? "").trim().replace(/^#?/, "#"); if (/^#[0-9a-f]{3}$/i.test(h)) h = "#" + [...h.slice(1)].map(c => c + c).join(""); return HEX.test(h) ? h.toLowerCase() : null; };
async function savePalette(list) { await setUserData(PALETTE_KEY, list.slice(0, PALETTE_MAX)); if (mode) setMode(mode); }
function useCustom(c) { pen.color = c; pen.custom = true; setMode("pen"); }
let current = null;         // 긋는 중인 선
const remoteInk = new Map(); // userId → {pts, color, w, chalk}

/* ───────── 에셋 ───────── */

/** 있으면 쓰는 그림 파일 (나노바나나 등으로 만든 그림을 이 이름으로 넣으면 된다) */
export const ASSETS = ["desk", "cabinet", "drawer", "drawer-pull", "typewriter", "tray", "paper-stack", "cork", "whiteboard", "chalk", "felt", "wall", "wallpaper", "drawer-inside", "desk-top",
  "floor", "frame-wood", "frame-whiteboard", "frame-chalk", "plaque", "label-holder", "lamp", "blinds", "polaroid", "prop-mug", "prop-phone", "prop-ashtray", "prop-magnifier", "paper", "cab-top", "cab-lip", "folder-flat"];
// 그림 파일 위치: 이 스크립트 기준 상대 경로라서 설치 폴더 이름이나 서버 경로 접두어와 상관없이 맞는다
const ART_BASE = new URL("../../../assets/board/", import.meta.url).href;
let assetList = null;   // assets/board/assets.json 에 적힌 이름 (실패하면 ASSETS 전체를 그대로 쓴다)
/** 그림 모드: "art"(그림 에셋) · "vector"(코드로 그린 기본 그림). 기능 관리 > 수사 보드 옵션 */
export const artMode = () => (getFeatureState("board")?.options?.art === "vector" ? "vector" : "art");
async function probeAssets(root) {
  if (!assetList) {
    try {
      const res = await fetch(`${ART_BASE}assets.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      assetList = (await res.json()).filter(n => ASSETS.includes(n));
    } catch (err) {
      console.warn("crafter-core | 수사 보드 그림 목록(assets.json)을 못 읽어서 기본 목록으로 불러요.", ART_BASE, err);
      assetList = ASSETS.filter(n => n !== "prop-magnifier");
    }
  }
  applyArt(root);
}
/** 지금 그림 모드에 맞춰 has-art-* 표시를 붙이거나 뗀다 */
export function applyArt(root = board.root) {
  if (!root || !assetList) return;
  const on = artMode() === "art";
  root.dataset.art = on ? "art" : "vector";
  for (const name of assetList) {
    root.classList.toggle(`has-art-${name}`, on);
    if (on) root.style.setProperty(`--cb-art-${name}`, `url("${ART_BASE}${name}.webp")`);
  }
  board.render();   // 서류함 칸 배치 등 그림에 맞춰 다시 그리기
}

/* ───────── 그리기 ───────── */

function render(stage) {
  const root = board.root;
  if (!root.dataset.assets) { root.dataset.assets = "1"; probeAssets(root); }
  const cork = stage.querySelector(".cb-cork");
  const sf = surface();
  if (cork.dataset.surface !== sf) {
    for (const k of Object.keys(SURFACES)) cork.classList.toggle(`surface-${k}`, k === sf);
    cork.dataset.surface = sf;
    root.dataset.surface = sf;
  }
  const plaque = cork.querySelector(".cb-plaque");
  const title = config().title ?? "";
  plaque.hidden = !title;
  if (plaque.textContent !== title) plaque.textContent = title;
  if (plaque.tabIndex < 0) { plaque.tabIndex = 0; plaque.setAttribute("role", "button"); }
  plaque.setAttribute("aria-label", `보드 제목: ${title} (누르면 바꾸기)`);
  drawInk(stage);
}

/** 저장 전 선 다듬기: 거의 일직선인 점은 빼서(오차 1.2px) 저장 크기를 줄인다 */
function slim(pts, eps = 1.2) {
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

const pathOf = pts => {
  if (!pts.length) return "";
  let d = `M${pts[0]},${pts[1]}`;
  for (let i = 2; i < pts.length - 2; i += 2) {
    const mx = (pts[i] + pts[i + 2]) / 2, my = (pts[i + 1] + pts[i + 3]) / 2;
    d += ` Q${pts[i]},${pts[i + 1]} ${mx},${my}`;
  }
  if (pts.length > 2) d += ` L${pts[pts.length - 2]},${pts[pts.length - 1]}`;
  else d += ` l0.1,0`;
  return d;
};

function drawInk(stage) {
  const svg = stage.querySelector(".cb-ink");
  if (!svg) return;
  const strokes = board.items().filter(i => i.kind === "stroke").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  const chalky = s => s.tool === "chalk";
  const line = (pts, color, w, chalk, attrs = "") =>
    `<path ${attrs} d="${pathOf(pts)}" class="cb-stroke ${chalk ? "is-chalk" : ""}" style="stroke:${esc(color)};stroke-width:${WIDTHS[w] ?? 8}"/>`;
  // 저장된 선은 바뀔 때만 다시 만들고, 지금 긋는 선만 따로 고친다
  let saved = svg.querySelector(":scope > .cb-ink__saved"), live = svg.querySelector(":scope > .cb-ink__live");
  if (!saved) {
    svg.innerHTML = `<defs><filter id="cb-chalk-fx" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></defs><g class="cb-ink__saved"></g><g class="cb-ink__live"></g>`;
    saved = svg.querySelector(".cb-ink__saved"); live = svg.querySelector(".cb-ink__live");
  }
  const key = strokes.map(s => `${s.id}:${s.updatedAt ?? 0}:${s.color}:${s.w}`).join(",");
  if (saved._key !== key) { saved._key = key; saved.innerHTML = strokes.map(s => line(s.pts ?? [], s.color, s.w, chalky(s), `data-stroke="${s.id}"`)).join(""); }
  const now = [...remoteInk.values()].map(r => line(r.pts, r.color, r.w, r.chalk, `data-live="1"`));
  if (current) now.push(line(current.pts, current.color, current.w, current.chalk));
  const html = now.join("");
  if (live._html !== html) { live._html = html; live.innerHTML = html; }
}

function capturePointer(ev) {
  if (!mode || ev.button !== 0) return false;
  if (ev.target.closest(".cb-inkbar")) return false;
  ev.preventDefault();
  const w = board.win();
  const chalk = surface() === "chalk" || surface() === "felt";
  if (mode === "eraser") { eraseDrag(ev); return true; }
  const p = board.toStage(ev.clientX, ev.clientY);
  current = { pts: [Math.round(p.x), Math.round(p.y)], color: pen.color ?? SURFACES[surface()].ink[0], w: pen.w, chalk };
  let last = 0;
  const move = e => {
    const q = board.toStage(e.clientX, e.clientY);
    const n = current.pts.length;
    if (Math.hypot(q.x - current.pts[n - 2], q.y - current.pts[n - 1]) < 3) return;
    current.pts.push(Math.round(q.x), Math.round(q.y));
    const now = Date.now();
    if (now - last > 60) { last = now; board.live({ op: "ink", pts: current.pts.slice(-400), color: current.color, w: current.w, chalk }); }
    board.render();
  };
  const end = () => {
    w.removeEventListener("pointermove", move);
    w.removeEventListener("pointerup", end);
    const s = current;
    current = null;
    board.live({ op: "inkEnd" }, true);
    if (s && s.pts.length >= 2) board.save({ id: newId(), kind: "stroke", pts: slim(s.pts).slice(0, 1200), color: s.color, w: s.w, tool: s.chalk ? "chalk" : "marker", owner: game.user.id });
    board.render();
  };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", end);
  return true;
}

function onLive(p, senderId) {
  if (p.op === "ink") remoteInk.set(senderId, { pts: p.pts ?? [], color: p.color, w: p.w, chalk: p.chalk });
  else if (p.op === "inkEnd" || p.op === "bye") remoteInk.delete(senderId);
}

/* ───────── 지우개 ─────────
 * 화면 요소를 찍어 보는 대신, 커서가 지나간 길과 선(점 목록) 사이 거리를 무대 좌표로 잰다.
 * 빠르게 문질러도 사이를 촘촘히 채워 보고, 손을 떼면 한꺼번에 지워 Ctrl+Z 한 번으로 되돌린다. */
const segDist = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
function strokeHit(s, x, y, r) {
  const p = s.pts ?? [];
  const reach = r + (WIDTHS[s.w] ?? 8) / 2;
  if (p.length === 2) return Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 2; i < p.length; i += 2) if (segDist(x, y, p[i - 2], p[i - 1], p[i], p[i + 1]) <= reach) return true;
  return false;
}
function eraseDrag(ev) {
  const w = board.win();
  const gone = new Set();
  const list = board.items().filter(i => i.kind === "stroke" && board.mayEdit(i, "remove"));
  const r = () => Math.max(6, 10 / (Number(board.root?.style.getPropertyValue("--cb-scale")) || 1));
  let last = board.toStage(ev.clientX, ev.clientY);
  const hitAt = q => {
    for (const s of list) if (!gone.has(s.id) && strokeHit(s, q.x, q.y, r())) {
      gone.add(s.id);
      board.stage?.querySelector(`.cb-stroke[data-stroke="${s.id}"]`)?.classList.add("is-erased");
    }
  };
  hitAt(last);
  const move = e => {
    const q = board.toStage(e.clientX, e.clientY);
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - last.x, q.y - last.y) / 4));
    for (let i = 1; i <= n; i++) hitAt({ x: last.x + (q.x - last.x) * i / n, y: last.y + (q.y - last.y) * i / n });
    last = q;
  };
  const end = () => {
    w.removeEventListener("pointermove", move);
    w.removeEventListener("pointerup", end);
    w.removeEventListener("pointercancel", end);
    if (gone.size) board.batch([...gone].map(id => ({ op: "remove", id })));
  };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", end);
  w.addEventListener("pointercancel", end);
}

/* ───────── 그리기 도구 줄 ───────── */

function setMode(next) {
  if (next && !mode) board.toolOn("decor");
  mode = next;
  const root = board.root;
  if (!root) return;
  root.classList.toggle("is-inking", !!mode);
  root.classList.toggle("is-erasing", mode === "eraser");
  root.querySelector("[data-ink-toggle]")?.classList.toggle("is-on", !!mode);
  let bar = root.querySelector(".cb-inkbar:not(.cb-pointerbar)");
  if (!mode) { bar?.remove(); return; }
  if (!bar) {
    bar = board.doc().createElement("div");
    bar.className = "cb-inkbar";
    root.querySelector(".crafter-board")?.append(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.ink) { pen.color = b.dataset.ink; pen.custom = b.hasAttribute("data-mine"); setMode("pen"); }
      else if (b.hasAttribute("data-ink-save")) {
        const c = normHex(bar.querySelector("[data-ink-hex]").value) ?? (pen.custom ? pen.color : null);
        if (!c) return ui.notifications.warn("#RRGGBB 꼴의 색 코드를 넣어 주세요.");
        const list = myPalette().filter(x => x !== c);
        if (list.length >= PALETTE_MAX) ui.notifications.info(`팔레트는 ${PALETTE_MAX}색까지라 가장 오래된 색을 뺐어요.`);
        pen.color = c; pen.custom = true;
        savePalette([...list.slice(-(PALETTE_MAX - 1)), c]);
      }
      else if (b.dataset.width) { pen.w = b.dataset.width; setMode("pen"); }
      else if (b.hasAttribute("data-eraser")) setMode(mode === "eraser" ? "pen" : "eraser");
      else if (b.hasAttribute("data-clear-mine")) clearMine(ev.shiftKey);
      else if (b.hasAttribute("data-done")) setMode(null);
    });
    // 내 팔레트 색: 오른쪽 클릭으로 빼기
    bar.addEventListener("contextmenu", ev => {
      const b = ev.target.closest("[data-mine]");
      if (!b) return;
      ev.preventDefault();
      savePalette(myPalette().filter(c => c !== b.dataset.ink));
    });
    bar.addEventListener("input", ev => {
      if (ev.target.matches("[data-ink-picker]")) {
        pen.color = ev.target.value; pen.custom = true; mode = "pen";
        bar.querySelector("[data-ink-hex]").value = ev.target.value;
        ev.target.parentElement.style.setProperty("--swc", ev.target.value);
        bar.querySelectorAll("[data-ink]").forEach(x => x.classList.remove("is-on"));
        ev.target.parentElement.classList.add("is-on");
      }
    });
    bar.addEventListener("change", ev => { if (ev.target.matches("[data-ink-picker]")) useCustom(ev.target.value); });
    bar.addEventListener("keydown", ev => {
      if (!ev.target.matches("[data-ink-hex]") || ev.key !== "Enter") return;
      ev.preventDefault();
      const c = normHex(ev.target.value);
      if (c) useCustom(c); else ui.notifications.warn("#RRGGBB 꼴의 색 코드를 넣어 주세요.");
    });
  }
  const sf = SURFACES[surface()];
  if (!pen.color || (!pen.custom && !sf.ink.includes(pen.color))) pen.color = sf.ink[0];
  const mine = myPalette();
  const isCustom = pen.custom && !sf.ink.includes(pen.color);
  bar.innerHTML = `<span class="cb-inkbar__label"><i class="fa-solid fa-pen-nib"></i> ${surface() === "chalk" ? "분필" : "마커"}</span>
    ${sf.ink.map(c => `<button type="button" data-ink="${c}" style="--sw:${c}" class="cb-inkbar__color ${mode === "pen" && pen.color === c ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}
    ${mine.length ? `<span class="cb-inkbar__sep"></span>${mine.map(c => `<button type="button" data-ink="${c}" data-mine style="--sw:${c}" class="cb-inkbar__color ${mode === "pen" && pen.color === c ? "is-on" : ""}" aria-label="내 색 ${c}" title="내 색 ${c} · 오른쪽 클릭으로 빼기"></button>`).join("")}` : ""}
    <label class="cb-inkbar__color is-custom ${isCustom && !mine.includes(pen.color) ? "is-on" : ""}" title="색 직접 고르기" ${isCustom ? `style="--swc:${pen.color}"` : ""}><input type="color" data-ink-picker value="${isCustom ? pen.color : "#3366cc"}" aria-label="색 직접 고르기"></label>
    <input type="text" class="cb-inkbar__hex" data-ink-hex maxlength="7" placeholder="#RRGGBB" value="${isCustom ? pen.color : ""}" aria-label="색 코드" title="색 코드를 넣고 Enter">
    <button type="button" data-ink-save title="이 색을 내 팔레트에 추가 (최대 ${PALETTE_MAX}색)" aria-label="내 팔레트에 추가"><i class="fa-solid fa-plus"></i></button>
    <span class="cb-inkbar__sep"></span>
    ${Object.entries({ thin: "가늘게", mid: "보통", bold: "굵게" }).map(([k, l]) =>
      `<button type="button" data-width="${k}" class="${pen.w === k && mode === "pen" ? "is-on" : ""}" title="${l}"><i style="--bw:${WIDTHS[k] / 2 + 2}px"></i></button>`).join("")}
    <span class="cb-inkbar__sep"></span>
    <button type="button" data-eraser class="${mode === "eraser" ? "is-on" : ""}" title="지우개: 선을 문지르면 지워요"><i class="fa-solid fa-eraser"></i></button>
    <button type="button" data-clear-mine title="${game.user.isGM ? "그린 선 모두 지우기" : "내가 그린 선 모두 지우기"} (Shift를 누른 채 누르면 묻지 않고 바로)" aria-label="${game.user.isGM ? "그린 선 모두 지우기" : "내가 그린 선 모두 지우기"}"><i class="fa-solid fa-broom"></i></button>
    <button type="button" data-done class="is-primary"><i class="fa-solid fa-xmark"></i> 닫기</button>`;
}

/** 빗자루: 플레이어는 자기가 그린 선을, GM은 보드(지금 보드)의 그린 선을 모두 지운다 */
async function clearMine(quick = false) {
  const all = board.items().filter(i => i.kind === "stroke");
  const mine = game.user.isGM ? all : all.filter(i => i.owner === game.user.id);
  if (!mine.length) return ui.notifications.info(game.user.isGM ? "지울 그림이 없어요." : "지울 내 그림이 없어요.");
  const ok = quick || await board.modal({ title: "그린 선 지우기", icon: "fa-solid fa-broom", submit: "지우기",
    extra: `<p class="cb-modal__hint">${game.user.isGM ? "보드에 그린 선을 모두" : "내가 그린 선을 모두"} 지울까요? (${mine.length}개) Ctrl+Z로 되돌릴 수 있어요.</p>` });
  if (!ok) return;
  await board.batch(mine.map(s => ({ op: "remove", id: s.id })));
  ui.notifications.info(`그린 선 ${mine.length}개를 지웠어요.`);
}

/* ───────── 꾸미기 메뉴 ───────── */

function decorMenu(btn) {
  const r = btn.getBoundingClientRect();
  const cur = surface();
  const { m, close } = board.menu(`<div class="crafter-note-menu__label">보드 재질</div>
    ${Object.entries(SURFACES).map(([k, s]) => `<button type="button" data-surface="${k}" class="${k === cur ? "is-on" : ""}"><i class="${s.icon}"></i> ${s.label}</button>`).join("")}
    <div class="crafter-note-menu__label">사건 이름판</div>
    <button type="button" data-title><i class="fa-solid fa-signature"></i> ${config().title ? "이름판 고치기" : "이름판 달기"}</button>
    ${config().title ? `<button type="button" data-title-off><i class="fa-solid fa-xmark"></i> 이름판 떼기</button>` : ""}`, r.left, r.bottom + 6);
  m.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.dataset.surface) { saveConfig({ surface: b.dataset.surface }); if (mode) setTimeout(() => setMode(mode), 50); }
    else if (b.hasAttribute("data-title")) editTitle();
    else if (b.hasAttribute("data-title-off")) saveConfig({ title: "" });
  });
}

async function editTitle() {
  const v = await board.modal({ title: "사건 이름판", icon: "fa-solid fa-signature",
    fields: [{ name: "title", label: "이름 (예: 인스머스 등대지기 실종 사건)", value: config().title ?? "" }] });
  if (v) saveConfig({ title: v.title.trim().slice(0, 40) });
}

board.onLive(onLive);

board.onOptions(() => applyArt());

registerBoardPart({
  id: "decor",
  toolOff: () => { if (mode) setMode(null); },
  render, capturePointer,
  toolbar: () => `<button type="button" data-decor><i class="fa-solid fa-palette"></i> 꾸미기</button>
    <button type="button" data-ink-toggle><i class="fa-solid fa-marker"></i> 그리기</button>`,
  onToolbar: b => {
    if (b.hasAttribute("data-decor")) decorMenu(b);
    else if (b.hasAttribute("data-ink-toggle")) setMode(mode ? null : "pen");
  },
  pointerDown: ev => {
    if (!ev.target.closest(".cb-plaque")) return false;
    editTitle();
    return true;
  },
  activate: t => { if (!t.closest?.(".cb-plaque")) return false; editTitle(); return true; },
  onClose: () => { mode = null; current = null; remoteInk.clear(); }
});
