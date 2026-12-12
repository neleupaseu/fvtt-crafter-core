import { installTips, removeTips } from "../../ui/tip.mjs";
import { colorName } from "../../ui/string-art.mjs";
import { MODULE_ID } from "../../constants.mjs";
import { isEnabled } from "../registry.mjs";
import { esc, whenReady, dockSlot, cleanupDock, playSound } from "../../ui/overlay.mjs";
import { floatingWindow, byId } from "../../ui/window.mjs";
import { registerStore, getItems, getItem, upsertItem, removeItem, batchItems, getTrash, restoreTrash, emptyTrash, migrateStore, storeHook, newId } from "../../net/world-store.mjs";
import { onSocket, emitSocket } from "../../net/socket.mjs";
import {
  PIN_STYLES, PIN_COLORS, STRING_COLORS, PIN_ANCHOR, pinSVG, stringSVG, curvePath, solveLinks, hitString,
  linkEnd, parseEnd, endsCards, Sway, pointAt, nearestT
} from "../../ui/string-art.mjs";
import { TAG_STYLES, TAG_COLORS, TAG_INKS, tagOf, tagHTML } from "./board-tags.mjs";
import { pinStylePicker, pinColorPicker } from "../note-pins.mjs";
import { FORMS, formOf } from "./board-forms.mjs";
import { openTutorial, closeTutorial } from "./board-tutorial.mjs";

/**
 * 수사 보드: 모두가 함께 쓰는 코르크 보드. 누구든 자기 화면에서 따로 열고 닫는다(장면과 상관없음).
 *
 *  - 무대는 2400×1500 가상 좌표. 창 크기에 맞춰 줄이고, 휠로 확대·빈 곳 끌기로 이동한다.
 *  - 카드: 메모·서류(타자기 양식)·사진·지도·핸드아웃(Foundry 문서). 압정 모양·색은 카드마다.
 *  - 실: 압정에서 끌어 카드나 다른 실 위에 놓는다. 실에서 끌어도 그 점에서 새 실이 나온다.
 *  - 저장은 월드 저장소 "board"(GM이 대신 씀). 끄는 동안의 움직임은 소켓으로 바로 보내 다른 사람 화면에서도 카드와 실이 따라 움직인다.
 *  - 창 밖으로 꺼낼 수 있다. 모든 이벤트·메뉴는 보드가 든 문서(document) 기준으로 처리한다.
 *
 * 가구(책상·서류함)와 타자기는 registerBoardPart로 붙는다.
 */
const FEATURE = "board";
const STORE = "board";
export const W = 2400, H = 1440;
export const CORK = { x: 60, y: 40, w: 1820, h: 900 };
const WIN_ID = "crafter-board";
const LAST_STRING = "boardStringColor";
export const PAPER_COLORS = ["#FFF3A3", "#FFD6E0", "#CDEFC8", "#CFE6FF", "#F4EBDD", "#FFE0B8"];
const SIZE = { note: 220, doc: 300, image: 260, map: 420, handout: 220 };
export const TYPE_LABEL = { note: "메모", doc: "서류", image: "사진", map: "지도", handout: "핸드아웃" };

const me = () => game.user.id;
const hasGM = () => game.users.some(u => u.isGM && u.active);

let win = null;          // floatingWindow
let root = null;         // .crafter-board 요소
let view = { s: 1, px: 0, py: 0 };
const sway = new Sway();
let geo = new Map();
const overrides = new Map();   // id → {x, y, t}: 끄는 중이거나 저장을 기다리는 위치
const remoteDraw = new Map();  // userId → {from, p, color}
const lifted = new Set();      // 들고 있어서 압정이 뽑힌 카드 (나 또는 다른 사람)
const LIFT = 16;
const viewers = new Map();     // userId → 마지막 신호 시각
let drawing = null;            // 내가 긋는 실
const selected = new Set();    // Shift로 고른 카드들
let frame = 0;
const parts = [];              // 가구 등 덧붙는 부품

/* ───────── 바깥에 내주는 도구 ───────── */

export const board = {
  get root() { return root; },
  /** 보드 도구(그리기·도장·포인터)는 한 번에 하나만 켜진다. 켜는 쪽이 부르면 나머지는 꺼진다. */
  toolOn: id => { for (const p of parts) if (p.id !== id) p.toolOff?.(); },
  get stage() { return root?.querySelector(".cb-stage"); },
  items: () => cached().list,
  item: id => cached().byId.get(id),
  cards: () => cached().cards,
  upsert: item => save(item),
  remove: id => drop(id),
  batch: ops => saveMany(ops),
  lock: () => lockLevel(),
  /** 보드 설정 한 벌 (이름판, 재질, 분위기, 서랍 칸 수, 잠금, 사건, 스탠드) */
  config: () => cached().byId.get("board-config") ?? {},
  saveConfig: patch => save({ id: "board-config", kind: "config", ...(cached().byId.get("board-config") ?? {}), ...patch }),
  centerOn: c => centerOn(c), raw: () => cached().raw, caseId: () => cached().cur, clearSelection: () => { selected.clear(); scheduleRender(); },
  mayEdit: (item, op) => mayEdit(item, op),
  toStage, cardEl: id => root?.querySelector(`.cb-card[data-id="${id}"]`),
  menu: (...a) => popMenu(...a), modal: (...a) => modal(...a), render: () => scheduleRender(),
  doc: () => root?.ownerDocument ?? document, win: () => root?.ownerDocument?.defaultView ?? window,
  resetPos: id => { overrides.delete(id); scheduleRender(); },
  onOptions: fn => artHooks.push(fn),
  canDelete, cardHTML: c => cardHTML(c), editCard: c => editCard(c), noteHTML: (n, w) => noteHTML(n, w), fitNotes: scope => fitNotes(scope), live: (p, f) => live(p, f), onLive: fn => liveHandlers.push(fn), save
};
const liveHandlers = [];
const artHooks = [];   // 기능 옵션(그림 모드)이 바뀌면 부르는 함수들

/* 저장소 읽기는 바뀔 때까지 한 벌만 만든다 (그릴 때마다 보드 전체를 다시 읽지 않게) */
let cache = null;
/* 사건별 보드: 카드·실·그림·도장은 사건마다 따로, 방(가구·소품·이름표·설정)은 함께 쓴다 */
const SCOPED = new Set(["card", "link", "stroke", "stamp"]);
const caseOf = i => i.case ?? "main";
const activeCase = cfg => cfg?.activeCase ?? "main";
/** 예전 기본 이름 '첫 사건'은 '기본 보드'로 보여 준다 */
export const casesOf = cfg => (cfg?.cases?.length ? cfg.cases : [{ id: "main", name: "기본 보드" }]).map(k => k.name === "첫 사건" ? { ...k, name: "기본 보드" } : k);
function cached() {
  if (!cache) {
    const sec = secrets();
    // GM 화면: 숨긴 카드의 내용은 비밀 문서에서 채운다
    const raw = getItems(STORE).map(i => i.kind === "card" && i.hidden && sec[i.id] ? { ...i, ...sec[i.id] } : i);
    const cur = activeCase(raw.find(i => i.id === "board-config"));
    const gm = game.user.isGM;
    // 숨긴 카드는 GM만 본다 (플레이어 화면에선 카드와 거기 걸린 실이 없는 것처럼)
    const list = raw.filter(i => (!SCOPED.has(i.kind) || caseOf(i) === cur) && (gm || !(i.kind === "card" && i.hidden)));
    cache = { raw, cur, list, byId: new Map(list.map(i => [i.id, i])), cards: list.filter(i => i.kind === "card") };
  }
  return cache;
}

/**
 * 부품 등록. part = { id, render(stageEl, board), dropTest(p, card) → 대상|null, drop(target, card, p), highlight(target|null) }
 */
export function registerBoardPart(part) { parts.push(part); }

/* ───────── 저장 ───────── */

/* 잠금: open(누구나) · own(자기 것만) · view(보기만, 포인터는 됨). GM은 언제나 고칠 수 있다 */
export const LOCKS = { open: "누구나 고치기", own: "자기 것만 고치기", view: "보기만 (GM만 고치기)" };
const lockLevel = () => LOCKS[board.item("board-config")?.lock] ? board.item("board-config").lock : "open";
function lockAllows(user, op, item, prev, lock) {
  if (user.isGM) return true;
  if (lock === "view") return false;
  if (op === "remove") {
    const mine = prev?.createdBy === user.id || prev?.owner === user.id;
    if (lock === "own") return mine;
    // '누구나 고치기'에선 다른 사람이 붙인 카드도 뗄 수 있다(휴지통에 7일 남아 되살릴 수 있음). GM이 숨긴 카드·보드 설정만 GM 몫
    if (prev?.kind === "card") return mine || !prev.hidden;
    return mine || ["link", "stroke", "stamp", "prop"].includes(prev?.kind);
  }
  if (lock === "own" && prev) return prev.createdBy === user.id || prev.owner === user.id;
  if (lock === "own" && item?.id === "board-config") return false;
  if (item?.id === "board-config") {
    // 잠금·플레이어 허용 같은 GM 설정은 GM만. 보드 고르기·추가는 GM이 '플레이어도 허용'을 켰을 때만
    const changed = k => k in item && JSON.stringify(item[k] ?? null) !== JSON.stringify(prev?.[k] ?? null);
    if (changed("lock") || changed("casesPlayers")) return false;
    if ((changed("activeCase") || changed("cases")) && !prev?.casesPlayers) return false;
  }
  return true;
}
function mayEdit(item, op = "upsert") {
  return lockAllows(game.user, op, item, item?.id ? board.item(item.id) : null, lockLevel());
}
function warnLocked() {
  ui.notifications.warn(lockLevel() === "view" ? "GM이 보드를 '보기만'으로 잠가 두었어요." : "GM이 보드를 '자기 것만 고치기'로 잠가 두었어요. 다른 사람이 붙인 것은 고칠 수 없어요.");
  return false;
}
function noGM() { ui.notifications.warn("수사 보드는 GM이 접속해 있을 때만 바꿀 수 있어요."); return false; }

/* 되돌리기: 내가 바꾼 것만, 최근 20번. 바꾸기 전 모습을 기억했다가 그대로 다시 놓는다 */
const undoStack = [];
const UNDO_MAX = 20;
let undoing = false;
function remember(ids) {
  if (undoing) return;
  const step = ids.map(id => ({ id, prev: board.item(id) ? foundry.utils.deepClone(board.item(id)) : null }));
  undoStack.push(step);
  if (undoStack.length > UNDO_MAX) undoStack.shift();
}
async function undo() {
  const step = undoStack.pop();
  if (!step) { ui.notifications.info("되돌릴 것이 없어요."); return; }
  if (!hasGM()) { undoStack.push(step); return noGM(); }
  undoing = true;
  try {
    await batchItems(STORE, step.map(({ id, prev }) => prev ? { op: "put", item: prev } : { op: "remove", id }));
    for (const { id } of step) overrides.delete(id);
  } finally { undoing = false; }
  ui.notifications.info("되돌렸어요.");
}

/* ───────── 숨긴 카드의 비밀 보관 ─────────
 * 월드 설정은 모든 접속자에게 전해지므로, 숨긴 카드의 내용(제목·본문·그림 등)은 GM만 볼 수 있는
 * 저널 문서(소유권 없음)의 플래그에 옮겨 둔다. 보드 저장소에는 위치·모양만 남는다. 공개하면 다시 합친다. */
const SECRET_KEYS = ["title", "body", "back", "fields", "form", "img", "uuid", "sheets"];
const SECRET_NAME = "Crafter 수사 보드 비밀 (GM 전용 · 지우지 마세요)";
const secretDoc = () => game.journal?.find(j => j.getFlag?.(MODULE_ID, "boardSecrets"));
function secrets() { return (game.user.isGM && secretDoc()?.getFlag(MODULE_ID, "cards")) || {}; }
async function writeSecrets(patch) {
  const keys = Object.keys(patch);
  if (!keys.length || !game.user.isGM) return;
  let doc = secretDoc();
  doc ??= await JournalEntry.create({ name: SECRET_NAME, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { boardSecrets: true, cards: {} } } });
  const upd = {};
  for (const id of keys) {
    if (patch[id]) upd[`flags.${MODULE_ID}.cards.${id}`] = patch[id];
    else upd[`flags.${MODULE_ID}.cards.-=${id}`] = null;
  }
  await doc.update(upd);
}
/** 저장할 항목을 보드 저장소 몫과 비밀 몫으로 나눈다 (GM만, 카드만) */
function splitSecret(item, patch) {
  if (!game.user.isGM || !item?.id) return item;
  const stub = getItem(STORE, item.id);
  if ((item.kind ?? stub?.kind) !== "card") return item;
  const sec = secrets()[item.id];
  const hidden = item.hidden ?? stub?.hidden;
  if (hidden) {
    const content = { ...(sec ?? {}) };
    if (!sec && stub) for (const k of SECRET_KEYS) if (stub[k] != null) content[k] = stub[k];
    const rest = { ...item };
    for (const k of SECRET_KEYS) { if (k in item && item[k] !== null) content[k] = item[k]; rest[k] = null; }
    patch[item.id] = content;
    return rest;
  }
  if (sec && item.hidden === false) { patch[item.id] = null; return { ...sec, ...item }; }
  return item;
}

/** 새로 붙이는 카드·실·그림·도장은 지금 사건에 속한다 */
function inCase(item) {
  if (!item || !SCOPED.has(item.kind) || item.case || getItem(STORE, item.id)) return item;
  return { ...item, case: cached().cur };
}
function save(item) {
  if (!hasGM()) return noGM();
  item = inCase(item);
  if (!mayEdit(item)) { if (item?.id) { overrides.delete(item.id); scheduleRender(); } return warnLocked(); }
  if (item?.id) remember([item.id]);
  const patch = {};
  item = splitSecret(item, patch);
  if (!Object.keys(patch).length) return upsertItem(STORE, item);
  return writeSecrets(patch).then(() => upsertItem(STORE, item));
}
/** 지우기도 저장과 같이 GM이 있어야 된다: 없으면 조용히 실패하지 않고 알려 준다 */
function drop(id) {
  if (!hasGM()) return noGM();
  if (!mayEdit({ id }, "remove")) return warnLocked();
  remember([id]);
  return removeItem(STORE, id);
}
/** 여러 개를 한 번에: [{op:"upsert", item} | {op:"remove", id}] — 되돌리기도 한 번에 */
function saveMany(ops) {
  if (!hasGM()) return noGM();
  const ok = ops.filter(o => o.op === "remove" ? mayEdit({ id: o.id }, "remove") : mayEdit(o.item));
  if (ok.length < ops.length && !ok.length) return warnLocked();
  remember(ok.map(o => o.id ?? o.item.id));
  const patch = {};
  const out = ok.map(o => o.item ? { ...o, item: splitSecret(inCase(o.item), patch) } : o);
  if (!Object.keys(patch).length) return batchItems(STORE, out);
  return writeSecrets(patch).then(() => batchItems(STORE, out));
}
function canDelete(item) {
  return item ? mayEdit(item, "remove") : false;
}

/* ───────── 좌표 ───────── */

function toStage(clientX, clientY) {
  const vp = root.querySelector(".cb-viewport").getBoundingClientRect();
  return { x: (clientX - vp.left - view.px) / view.s, y: (clientY - vp.top - view.py) / view.s };
}

function applyView() {
  const st = root?.querySelector(".cb-stage");
  if (st) st.style.transform = `translate(${view.px}px, ${view.py}px) scale(${view.s})`;
  root?.style.setProperty("--cb-scale", String(view.s));
  // 멀리서 볼 때는 실의 꼬임 무늬처럼 안 보이는 잔무늬를 빼서 가볍게 그린다
  if (root) root.dataset.zoom = view.s < 0.7 ? "far" : "near";
  const pct = root?.querySelector(".cb-zoom__pct");
  if (pct) pct.textContent = `${Math.round(view.s * 100)}%`;
}

function fitView() {
  const vp = root?.querySelector(".cb-viewport");
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  // 위쪽 도구 줄에 가리지 않게 그 아래 공간에 맞춘다
  const tb = root.querySelector(".cb-toolbar")?.getBoundingClientRect();
  const top = tb ? Math.max(0, tb.bottom - r.top + 6) : 0;
  const s = Math.min(r.width / W, (r.height - top) / H) || 0.5;
  view = { s, px: (r.width - W * s) / 2, py: top + (r.height - top - H * s) / 2 };
  applyView();
}

/** 화면 가운데를 기준으로 확대·축소 */
/** 카드 하나를 화면 가운데로 (너무 멀면 조금 당겨서) */
function centerOn(c) {
  const vp = root?.querySelector(".cb-viewport");
  if (!vp || !c) return;
  const r = vp.getBoundingClientRect();
  const p = pos(c), w = c.w || SIZE[c.type] || 220;
  view.s = Math.max(view.s, Math.min(0.9, r.width / W * 1.6));
  view.px = r.width / 2 - (p.x + w / 2) * view.s;
  view.py = r.height / 2 - (p.y + 120) * view.s;
  applyView();
}
function zoomStep(factor) {
  const r = root.querySelector(".cb-viewport").getBoundingClientRect();
  zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
}

/* 도구 줄: 붙이기 · 도구 · 방 꾸미기 세 묶음. 창이 좁으면 글자를 숨기고 아이콘만 (CSS) */
const TOOL_GROUP = { "data-typewriter": "add", "data-ink-toggle": "tool", "data-stamp-toggle": "tool", "data-pointer-toggle": "tool",
  "data-decor": "room", "data-mood-menu": "room", "data-props-toggle": "room", "data-search": "tool", "data-cases": "gm" };
function buildToolbar(bar) {
  const tmp = root.ownerDocument.createElement("div");
  tmp.innerHTML = parts.map(p => p.toolbar?.() ?? "").join("");
  for (const b of [...tmp.querySelectorAll("button")]) {
    const g = Object.entries(TOOL_GROUP).find(([attr]) => b.hasAttribute(attr))?.[1] ?? "room";
    (bar.querySelector(`[data-group="${g}"]`) ?? bar.querySelector('[data-group="room"]')).append(b);
  }
  for (const b of bar.querySelectorAll("[data-group] button")) {
    const label = b.textContent.trim();
    [...b.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).forEach(n => {
      const s = root.ownerDocument.createElement("span");
      s.className = "cb-tb-label";
      s.textContent = n.textContent.trim();
      n.replaceWith(s);
    });
    if (!b.title) b.title = label;
    b.setAttribute("aria-label", b.title);
  }
}

function zoomAt(clientX, clientY, factor) {
  const vp = root.querySelector(".cb-viewport").getBoundingClientRect();
  const fit = Math.min(vp.width / W, vp.height / H);
  const s = Math.min(3, Math.max(fit * 0.8, view.s * factor));
  const mx = clientX - vp.left, my = clientY - vp.top;
  view.px = mx - (mx - view.px) * (s / view.s);
  view.py = my - (my - view.py) * (s / view.s);
  view.s = s;
  applyView();
}

/* ───────── 카드 모양 ───────── */

const pos = c => overrides.get(c.id) ?? c;
const nl = s => esc(s).replace(/\n/g, "<br>");

/** 파일철에 덧붙인 종이: 보드에서는 본문 뒤로 한 압정에 겹쳐 보인다.
 *  파일철 안에서 놓은 방향을 줄여 따르고, 장마다 조금씩 다르게 비틀어 딱딱한 계단처럼 보이지 않게 한다 */
const jitter = (id, n) => { let h = 0; for (const ch of `${id}:${n}`) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((h >>> 0) % 1000) / 1000 - 0.5; };
function sheetsHTML(c) {
  const list = Array.isArray(c.sheets) ? c.sheets.slice(-6) : [];
  if (!list.length) return "";
  const badge = `<button type="button" class="cb-sheetcount" data-sheets title="덧붙인 종이 ${c.sheets.length}장 보기" aria-label="덧붙인 종이 ${c.sheets.length}장 보기"><i class="fa-solid fa-copy"></i> ${c.sheets.length}</button>`;
  const w = c.w || SIZE[c.type] || 220;
  const mx = c.folder?.mx ?? 450 + Math.max(10, (450 - Math.min(w, 400)) / 2), my = c.folder?.my ?? 30;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  return `<div class="cb-sheets" aria-hidden="true">${list.map((s, i) => {
    const depth = list.length - i;
    const dx = clamp((s.x - mx) * 0.22 + jitter(s.id, 1) * 26, -w * 0.32, w * 0.32);
    const dy = clamp((s.y - my) * 0.18 + depth * 7 + jitter(s.id, 2) * 14, -18, 70);
    const rot = clamp((s.rot ?? 0) * 1.4 + jitter(s.id, 3) * 7, -9, 9);
    const sw = clamp(s.w || 220, w * 0.7, w * 1.15);
    return `<div class="cb-sheet" style="left:${((w - sw) / 2 + dx).toFixed(1)}px;top:${dy.toFixed(1)}px;width:${sw.toFixed(0)}px;--srot:${rot.toFixed(1)}deg;z-index:${i}">
      ${noteHTML({ ...s, color: s.color || "#F4EBDD" }, sw)}</div>`;
  }).join("")}</div>${badge}`;
}

/** 메모지: 글이 길면 무한정 늘어나지 않고 여러 장(최대 4장) 겹친 모습이 된다. 아래 단추로 장을 넘겨 읽는다.
 *  h가 있으면 그 높이로 고정, 없으면 너비에 비례한 높이까지만 자란다. */
function noteHTML(n, w = 220) {
  return `<div class="cb-notepad" style="--paper:${esc(n.color || PAPER_COLORS[0])};--nh:${n.h || Math.round(w * 1.25)}px">
    <i class="cb-notepad__under" data-u="3"></i><i class="cb-notepad__under" data-u="2"></i><i class="cb-notepad__under" data-u="1"></i>
    <div class="cb-paper cb-note ${n.h ? "has-h" : ""}"><div class="cb-note__text"><div class="cb-note__flow">${n.title ? `<h4>${esc(n.title)}</h4>` : ""}<p>${nl(n.body ?? "")}</p></div></div></div>
    <button type="button" class="cb-note__page" data-note-page hidden title="다음 장 보기" aria-label="다음 장 보기"></button></div>`;
}
const NOTE_PAGES = 4;
/** 메모지 쪽 나누기: 줄 단위로 끊어 장마다 보여 줄 자리를 정한다 */
function fitNote(pad, page = Number(pad.dataset.page) || 0) {
  const note = pad.querySelector(".cb-note"), text = note?.querySelector(".cb-note__text"), flow = text?.firstElementChild;
  if (!flow || !pad.isConnected) return;
  note.style.height = ""; text.style.height = ""; text.style.flex = ""; flow.style.transform = "";
  const btn = pad.querySelector("[data-note-page]");
  const avail = text.clientHeight, total = flow.scrollHeight;
  if (!avail || total <= avail + 2) { pad.dataset.pages = "1"; pad.dataset.page = "0"; if (btn) btn.hidden = true; return; }
  const p = flow.querySelector("p");
  const lh = parseFloat((p.ownerDocument.defaultView ?? window).getComputedStyle(p).lineHeight) || 23;
  const titleH = p.offsetTop;
  const first = Math.max(1, Math.floor((avail - titleH) / lh)), rest = Math.max(1, Math.floor(avail / lh));
  const pages = Math.min(NOTE_PAGES, 1 + Math.ceil(Math.max(1, total - titleH - first * lh - 1) / (rest * lh)));
  page = ((page % pages) + pages) % pages;
  note.style.height = `${note.offsetHeight}px`;
  const off = page === 0 ? 0 : titleH + first * lh + (page - 1) * rest * lh;
  text.style.flex = "none";
  text.style.height = `${page === 0 ? titleH + first * lh : rest * lh}px`;
  flow.style.transform = `translateY(${-off}px)`;
  pad.dataset.pages = String(pages);
  pad.dataset.page = String(page);
  if (btn) { btn.hidden = false; btn.innerHTML = `${page + 1} / ${pages} <i class="fa-solid fa-caret-right"></i>`; }
}
const fitNotes = scope => scope?.querySelectorAll(".cb-notepad").forEach(pad => fitNote(pad));
function turnPage(btn) {
  const pad = btn.closest(".cb-notepad");
  if (pad) fitNote(pad, (Number(pad.dataset.page) || 0) + 1);
}

/** 뒤집을 수 있는 카드(사진·지도·핸드아웃·서류): 뒷면에 메모 */
const FLIPPABLE = new Set(["image", "map", "handout", "doc"]);
function cardHTML(c) {
  const front = frontHTML(c);
  if (!FLIPPABLE.has(c.type)) return front;
  return `<div class="cb-flip"><div class="cb-flip__front">${front}</div>
    <div class="cb-flip__back cb-back-${c.type}"><p>${c.back ? nl(c.back) : `<span class="cb-flip__empty">뒷면이 비어 있어요. 두 번 눌러 메모를 써 보세요.</span>`}</p></div></div>
    <button type="button" class="cb-card__flip" data-flip title="뒤집기"><i class="fa-solid fa-rotate"></i></button>`;
}
function frontHTML(c) {
  const title = esc(c.title || TYPE_LABEL[c.type] || "");
  switch (c.type) {
    case "doc": {
      const f = formOf(c);
      const vals = c.fields ?? {};
      return `<div class="cb-paper cb-doc">
        <header class="cb-doc__head"><span>${f.head}</span><b>${esc(f.label)}</b></header>
        ${f.photo && c.img ? `<img class="cb-doc__photo" src="${esc(c.img)}" alt="" draggable="false">` : ""}
        <dl>${f.fields.filter(([k]) => vals[k]).map(([k, label, long]) =>
          `<div class="${long ? "is-long" : ""}"><dt>${esc(label)}</dt><dd>${nl(vals[k])}</dd></div>`).join("") || `<div><dt>${esc(f.fields[0][1])}</dt><dd>&nbsp;</dd></div>`}</dl>
      </div>`;
    }
    case "image":
      return `<figure class="cb-photo ${c.bare ? "is-bare" : ""}">${c.img ? `<img src="${esc(c.img)}" alt="" draggable="false">` : `<div class="cb-photo__empty"><i class="fa-solid fa-image"></i></div>`}
        <figcaption>${title}</figcaption></figure>`;
    case "map":
      return `<figure class="cb-map ${c.bare ? "is-bare" : ""}">${c.img ? `<img src="${esc(c.img)}" alt="" draggable="false">` : `<div class="cb-photo__empty"><i class="fa-solid fa-map"></i></div>`}
        <figcaption>${title}</figcaption></figure>`;
    case "handout":
      return `<div class="cb-paper cb-handout">
        ${c.img ? `<img src="${esc(c.img)}" alt="" draggable="false">` : `<i class="${esc(c.icon || "fa-solid fa-book-open")} cb-handout__icon"></i>`}
        <h4>${title}</h4>${c.body ? `<p>${nl(c.body)}</p>` : ""}
        ${c.uuid || c.pdf ? `<button type="button" class="cb-handout__open" data-open-doc><i class="fa-solid ${c.pdf ? "fa-file-pdf" : "fa-up-right-from-square"}"></i> ${c.pdf ? "PDF 열기" : "열기"}</button>` : ""}
      </div>`;
    default:
      return noteHTML({ title: c.title || TYPE_LABEL.note, body: c.body, color: c.color, h: c.h }, c.w || SIZE.note);
  }
}

/** 좌·우·아래 가장자리를 끌어 크기를 바꾼다 (윗부분은 압정·옮기기 자리라 뺀다). 높이는 메모지만 */
const edgesHTML = c => `<span class="cb-edge is-l" data-edge="l" aria-hidden="true"></span><span class="cb-edge is-r" data-edge="r" aria-hidden="true"></span>${c.type === "note"
  ? `<span class="cb-edge is-b" data-edge="b" aria-hidden="true"></span>` : ""}<span class="cb-edge is-bl" data-edge="lb" aria-hidden="true"></span><span class="cb-edge is-br" data-edge="rb" aria-hidden="true" title="끌어서 크기 바꾸기"></span>`;
const CARD_W = [120, 640], PHOTO_W = [100, 1400], NOTE_H = [120, 900];
function startResize(ev, id, edge) {
  const c = board.item(id);
  const el = root.querySelector(`.cb-card[data-id="${id}"]`);
  if (!c || !el) return;
  ev.preventDefault();
  if (!mayEdit(c)) return warnLocked();
  const s0 = toStage(ev.clientX, ev.clientY), p0 = pos(c);
  const w0 = c.w || SIZE[c.type] || 220;
  const pad = el.querySelector(":scope > .cb-notepad"), note = pad?.querySelector(".cb-note");
  const h0 = note?.offsetHeight ?? 0;
  let w = w0, h = null, x = p0.x, moved = false;
  el.classList.add("is-resizing");
  track(ev, e => {
    const p = toStage(e.clientX, e.clientY);
    const dx = p.x - s0.x, dy = p.y - s0.y;
    if (!moved && Math.hypot(dx, dy) * view.s < 3) return;
    moved = true;
    const [lo, hi] = c.type === "image" || c.type === "map" ? PHOTO_W : CARD_W;
    // 메모지가 아닌 카드는 아래 모서리를 끌면 가로·세로 중 더 많이 움직인 쪽만큼 커진다(사진은 비율 그대로)
    const sx = edge.includes("l") ? -dx : dx;
    const grow = !note && edge.includes("b") && Math.abs(dy) > Math.abs(dx) ? dy : sx;
    if (edge !== "b") w = Math.round(Math.max(lo, Math.min(hi, w0 + grow)));
    if (edge.includes("l")) x = p0.x + (w0 - w);
    if (edge.includes("b") && note) {
      h = Math.round(Math.max(NOTE_H[0], Math.min(NOTE_H[1], h0 + dy)));
      note.classList.add("has-h");
      pad.style.setProperty("--nh", `${h}px`);
    }
    el.style.width = `${w}px`;
    el.style.left = `${x}px`;
    if (pad) fitNote(pad);
  }, () => {
    el.classList.remove("is-resizing");
    if (!moved) return;
    save({ id, w, x: Math.round(x), ...(h ? { h } : {}) });
  });
}

/** 카드 위 압정 상자 위치(무대 좌표)와 실이 감기는 점 */
const PIN_W = 44, PIN_H = 50;
function pinBox(c) {
  const p = pos(c);
  return { x: p.x + (c.w || SIZE[c.type] || 220) / 2 - PIN_W / 2, y: p.y - PIN_H * 0.55 - (lifted.has(c.id) ? LIFT : 0) };
}
function pinPoint(c) {
  const b = pinBox(c);
  const an = PIN_ANCHOR[c.pin?.style] ?? PIN_ANCHOR.pushpin;
  return { x: b.x + PIN_W * an.x, y: b.y + PIN_H * an.y };
}

/* ───────── 그리기 ───────── */

function scheduleRender() {
  if (!root || frame) return;
  const w = board.win();
  frame = w.requestAnimationFrame(() => { frame = 0; render(); });
}

const visibleCards = () => board.cards().filter(c => !c.in);

function render() {
  if (!root?.isConnected) return;
  const stage = root.querySelector(".cb-stage");
  const now = Date.now();
  const all = board.cards();
  // 저장이 반영됐거나 오래된 임시 위치는 버린다
  for (const [id, o] of overrides) {
    const c = all.find(k => k.id === id);
    if (!o.dragging && (!c || (Math.abs(c.x - o.x) < 0.5 && Math.abs(c.y - o.y) < 0.5) || now - o.t > 4000)) overrides.delete(id);
  }
  const lock = lockLevel();
  if (root.dataset.lock !== lock) {
    root.dataset.lock = lock;
    const b = root.querySelector("[data-lock-menu]");
    if (b) b.classList.toggle("is-on", lock !== "open");
    const chip = root.querySelector(".cb-lockchip");
    if (chip) { chip.hidden = lock === "open" || game.user.isGM; chip.lastChild.textContent = ` ${LOCKS[lock]}`; }
  }
  const cards = visibleCards();
  const layer = stage.querySelector(".cb-cards");
  const pins = stage.querySelector(".cb-pins");
  const seen = new Set();
  const cardEls = new Map([...layer.children].filter(e => !e.classList.contains("is-stowing")).map(e => [e.dataset.id, e]));
  const pinEls = new Map([...pins.children].filter(e => !e.classList.contains("is-leaving")).map(e => [e.dataset.id, e]));
  for (const c of cards) {
    seen.add(c.id);
    let el = cardEls.get(c.id);
    const stamp = JSON.stringify([c.type, c.title, c.body, c.color, c.img, c.fields, c.form, c.w, c.h, c.uuid, c.back, c.sheets, c.folder?.mx, c.folder?.my, c.bare, c.pdf, c.icon]);
    if (!el) {
      el = root.ownerDocument.createElement("div");
      el.className = `cb-card type-${c.type}`;
      el.dataset.id = c.id;
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      layer.append(el);
      // 처음 만들거나 가져온 카드: 쫙 붙고 압정이 탁 박힌다. 서랍에서 꺼낸 카드는 조용히 놓인다
      if (now - (c.createdAt ?? 0) < 4000 || now - (c.revealAt ?? 0) < 4000) el.dataset.slam = "1";
      else if (now - (c.outAt ?? 0) < 4000) el.classList.add("is-placing");
    }
    if (el.dataset.stamp !== stamp) {
      el.innerHTML = sheetsHTML(c) + cardHTML(c) + edgesHTML(c); el.dataset.stamp = stamp;
      const pad = el.querySelector(":scope > .cb-notepad");
      if (pad) fitNote(pad);
      el.setAttribute("aria-label", `${TYPE_LABEL[c.type] ?? "카드"}: ${c.title || ""} · Enter 고치기, 화살표 옮기기, 메뉴 키 메뉴`);
    }
    const p = pos(c);
    const gk = `${p.x}|${p.y}|${c.w || SIZE[c.type] || 220}|${overrides.get(c.id)?.dragging ? 4000 : (c.z ?? 1)}|${c.rot ?? 0}`;
    if (el.dataset.geo !== gk) {
      el.dataset.geo = gk;
      el.style.left = `${p.x}px`;
      el.style.top = `${p.y}px`;
      el.style.width = `${c.w || SIZE[c.type] || 220}px`;
      el.style.zIndex = String(overrides.get(c.id)?.dragging ? 4000 : (c.z ?? 1));
      el.style.setProperty("--rot", `${c.rot ?? 0}deg`);
    }
    el.classList.toggle("is-dragging", !!overrides.get(c.id)?.dragging);
    el.classList.toggle("is-flipped", !!c.flipped && FLIPPABLE.has(c.type));
    el.classList.toggle("is-secret", !!c.hidden);
    el.classList.toggle("is-selected", selected.has(c.id));
    // 압정
    let pin = pinEls.get(c.id);
    const style = PIN_STYLES[c.pin?.style] ? c.pin.style : "pushpin";
    if (!pin) {
      pin = root.ownerDocument.createElement("button");
      pin.type = "button";
      pin.className = "cb-pin";
      pin.dataset.id = c.id;
      pin.setAttribute("aria-label", "압정: 끌어서 실 잇기, 누르면 모양·색");
      pins.append(pin);
    }
    if (pin.dataset.style !== style) { pin.dataset.style = style; pin.innerHTML = pinSVG(style); }
    pin.classList.toggle("is-lifted", lifted.has(c.id));
    el.classList.toggle("is-held", lifted.has(c.id));
    if (el.dataset.slam) { delete el.dataset.slam; slam(el, pin, c); }
    const b = pinBox(c);
    const pgeo = `${b.x}|${b.y}|${c.pin?.color || PIN_COLORS[0]}`;
    if (pin.dataset.geo !== pgeo) {
      pin.dataset.geo = pgeo;
      pin.style.setProperty("--pin", c.pin?.color || PIN_COLORS[0]);
      pin.style.left = `${b.x}px`;
      pin.style.top = `${b.y}px`;
    }
  }
  // 보드에서 사라진 카드: 서랍·서류 더미에 들어갔으면 들어가는 연출 뒤에 지운다
  layer.querySelectorAll(".cb-card:not(.is-stowing)").forEach(el => {
    if (seen.has(el.dataset.id)) return;
    const c = all.find(k => k.id === el.dataset.id);
    const slot = c?.in && parts.map(p => p.slotPoint?.(c.in)).find(Boolean);
    if (!slot) return el.remove();
    stowAnim(el, slot, c.in);
  });
  pins.querySelectorAll(".cb-pin").forEach(el => {
    if (seen.has(el.dataset.id)) return;
    if (el.classList.contains("is-leaving")) return;
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 260);
  });
  for (const part of parts) { try { part.render?.(stage, board); } catch (err) { console.error("crafter-core | 보드 부품", err); } }
  drawStrings();
  renderViewers();
}

/** 처음 붙는 카드: 종이가 쫙 붙고(보드가 살짝 울림), 이어서 압정이 탁 박힌다 */
function slam(el, pin, c) {
  el.classList.add("is-slam");
  pin.classList.add("is-driving");
  const stage = root.querySelector(".cb-stage");
  const p = pos(c);
  const w = c.w || SIZE[c.type] || 220;
  const ring = (x, y, cls, delay) => setTimeout(() => {
    const r = root?.ownerDocument.createElement("i");
    if (!r || !stage.isConnected) return;
    r.className = `cb-impact ${cls}`;
    r.style.left = `${x}px`;
    r.style.top = `${y}px`;
    stage.append(r);
    setTimeout(() => r.remove(), 700);
  }, delay);
  ring(p.x + w / 2, p.y + 60, "is-paper", 230);
  const pp = pinPoint(c);
  ring(pp.x, pp.y, "is-pin", 560);
  setTimeout(() => {
    const cork = root?.querySelector(".cb-cork");
    if (!cork) return;
    cork.classList.remove("is-thud");
    void cork.offsetWidth;
    cork.classList.add("is-thud");
  }, 230);
  setTimeout(() => { if (root) playSound("sounds/lock.wav", 0.35); }, 560);
}

/** 내려놓으면 압정이 다시 박힌다 */
function press(id) {
  const pin = root?.querySelector(`.cb-pin[data-id="${id}"]`);
  const el = root?.querySelector(`.cb-card[data-id="${id}"]`);
  for (const x of [pin, el]) {
    if (!x) continue;
    x.classList.remove("is-pressing");
    void x.offsetWidth;
    x.classList.add("is-pressing");
  }
}

/** 카드가 서랍·서류 더미로 쏙 들어가는 연출 */
function stowAnim(el, slot, into) {
  const x = parseFloat(el.style.left) || 0, y = parseFloat(el.style.top) || 0;
  const w = el.offsetWidth || 220;
  el.classList.add("is-stowing");
  el.style.setProperty("--dx", `${slot.x - (x + w / 2)}px`);
  el.style.setProperty("--dy", `${slot.y - y}px`);
  for (const p of parts) p.pulse?.(into);
  const done = () => el.remove();
  el.addEventListener("animationend", done, { once: true });
  setTimeout(done, 900);
}

function drawStrings() {
  const svg = root.querySelector(".cb-strings");
  const cards = new Map(visibleCards().map(c => [c.id, c]));
  const links = board.items().filter(i => i.kind === "link");
  sway.active = false;
  geo = solveLinks(links, id => { const c = cards.get(id); return c ? pinPoint(c) : null; }, sway);
  sway.forget(new Set(geo.keys()));
  // 실마다 <g> 하나를 두고, 모양이 바뀐 실의 선만 고친다
  let lineBox = svg.querySelector(":scope > .cb-lines"), ghostBox = svg.querySelector(":scope > .cb-ghosts");
  if (!lineBox) {
    svg.innerHTML = `<g class="cb-lines"></g><g class="cb-ghosts"></g>`;
    lineBox = svg.firstElementChild; ghostBox = svg.lastElementChild;
  }
  const have = new Map([...lineBox.children].map(g => [g.dataset.link, g]));
  for (const l of links) {
    const g = geo.get(l.id);
    if (!g) continue;
    const d = curvePath(g.a, g.c, g.b);
    const color = l.color || STRING_COLORS[0];
    let el = have.get(l.id);
    have.delete(l.id);
    if (!el) {
      lineBox.insertAdjacentHTML("beforeend", stringSVG(d, color, { id: l.id }));
      el = lineBox.lastElementChild;
      el._d = d; el._c = color;
      continue;
    }
    if (el._d !== d) { el._d = d; for (const path of el.children) path.setAttribute("d", d); }
    if (el._c !== color) { el._c = color; el.style.setProperty("--string", color); }
  }
  for (const el of have.values()) el.remove();
  const out = [];
  const ghost = (from, p, color, cls) => {
    const a = endPoint(from, cards);
    if (a && p) out.push(stringSVG(curvePath(a, { x: (a.x + p.x) / 2, y: (a.y + p.y) / 2 + 22 }, p), color, { cls, hit: false }));
  };
  // 끝 신호를 못 받은 남의 실(연결이 끊기는 등)은 잠시 뒤 지운다
  for (const [uid, d] of remoteDraw) if (Date.now() - (d.t ?? 0) > 8000) remoteDraw.delete(uid);
  for (const [uid, d] of remoteDraw) ghost(d.from, d.p, d.color, `is-drawing is-remote u-${uid}`);
  if (drawing?.moved) ghost(drawing.from, drawing.p, drawing.color, "is-drawing");
  const gh = out.join("");
  if (ghostBox._html !== gh) { ghostBox._html = gh; ghostBox.innerHTML = gh; }
  const tags = links.map(l => tagHTML(tagDrag.has(l.id) && l.tag ? { ...l, tag: { ...l.tag, t: tagDrag.get(l.id) } } : l, geo.get(l.id))).join("");
  const tl = root.querySelector(".cb-tags");
  if (tl && tl.dataset.html !== tags) { tl.innerHTML = tags; tl.dataset.html = tags; }
  if (sway.active) scheduleRender();
}

function endPoint(end, cards) {
  const e = parseEnd(end);
  if (e.card) { const c = cards.get(e.card); return c ? pinPoint(c) : null; }
  const g = geo.get(e.link);
  return g ? pointAt(g.a, g.c, g.b, e.t) : null;
}

function renderViewers() {
  const box = root.querySelector(".cb-viewers");
  if (!box) return;
  const now = Date.now();
  for (const [id, t] of viewers) if (now - t > 45000) viewers.delete(id);
  const ids = [me(), ...[...viewers.keys()].filter(id => id !== me())];
  // 프로필 그림(플레이어 아바타 → 캐릭터 그림)이 있으면 그 그림, 없으면 이름 첫 글자
  const DEFAULT = /mystery-man|icons\/svg\//;
  const picOf = u => [u.avatar, u.character?.img].find(src => src && !DEFAULT.test(src));
  const html = ids.map(id => game.users.get(id)).filter(Boolean).map(u => {
    const pic = picOf(u);
    return `<span class="cb-viewer${pic ? " has-pic" : ""}" style="--who:${esc(u.color?.css ?? u.color ?? "#888")}" title="${esc(u.name)}님이 보드를 보고 있어요">${pic
      ? `<img src="${esc(pic)}" alt="${esc(u.name)}">` : `<b aria-hidden="true">${esc(u.name.slice(0, 1))}</b><span class="sr-only">${esc(u.name)}</span>`}</span>`;
  }).join("");
  if (box._html !== html) { box._html = html; box.innerHTML = html; }
}

/* ───────── 실시간 신호 ───────── */

let lastLive = 0;
function live(payload, force = false) {
  const now = Date.now();
  if (!force && now - lastLive < 45) return;
  lastLive = now;
  emitSocket("boardLive", payload, { local: false });
}

function onLive(p, { senderId }) {
  if (!isEnabled(FEATURE)) return;
  if (p.op === "here" || p.op === "ping") {
    viewers.set(senderId, Date.now());
    if (p.op === "here" && root) emitSocket("boardLive", { op: "ping" }, { local: false, recipients: [senderId] });
  } else if (p.op === "bye") { viewers.delete(senderId); remoteDraw.delete(senderId); }
  else if (p.op === "move") overrides.set(p.id, { x: p.x, y: p.y, t: Date.now(), remote: true });
  else if (p.op === "draw") remoteDraw.set(senderId, { from: p.from, p: p.p, color: p.color, t: Date.now() });
  else if (p.op === "drawEnd") remoteDraw.delete(senderId);
  else if (p.op === "pluck") sway.pluck(p.id, p.power ?? 7);
  else if (p.op === "grab") lifted.add(p.id);
  else if (p.op === "release") {
    lifted.delete(p.id);
    if (p.x != null) overrides.set(p.id, { x: p.x, y: p.y, t: Date.now(), remote: true });
    setTimeout(() => press(p.id), 0);
  }
  for (const h of liveHandlers) h(p, senderId);
  scheduleRender();
}

/* ───────── 메뉴·입력 창 (보드 안에 띄운다) ───────── */

function popMenu(html, clientX, clientY) {
  const doc = root.ownerDocument;
  root.querySelector(".cb-menu")?.remove();
  clearTimeout(peekTimer); peek(null);   // 미리보기가 메뉴(지우기 단추 등)를 가리지 않게
  const m = doc.createElement("div");
  m.className = "cb-menu crafter-note-menu";
  m.innerHTML = html;
  root.append(m);
  const rr = root.getBoundingClientRect();
  m.style.left = `${Math.max(4, Math.min(rr.width - 230, clientX - rr.left))}px`;
  m.style.top = `${Math.max(4, Math.min(rr.height - m.offsetHeight - 8, clientY - rr.top))}px`;
  const back = doc.activeElement;
  const close = () => {
    m.remove();
    doc.removeEventListener("pointerdown", outside, true);
    doc.removeEventListener("keydown", keys, true);
    if (back?.isConnected && m.contains(doc.activeElement) === false && root.contains(back)) back.focus?.({ preventScroll: true });
  };
  const outside = ev => { if (!ev.target.closest(".cb-menu")) close(); };
  // 키보드: Esc 닫기, 위·아래 화살표로 항목 이동
  const keys = ev => {
    if (!m.isConnected) return doc.removeEventListener("keydown", keys, true);
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); return; }
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    const list = [...m.querySelectorAll("button:not([disabled]), input, select")];
    if (!list.length) return;
    ev.preventDefault(); ev.stopPropagation();
    const i = list.indexOf(doc.activeElement);
    list[(i + (ev.key === "ArrowDown" ? 1 : -1) + list.length) % list.length].focus();
  };
  m.setAttribute("role", "menu");
  setTimeout(() => {
    doc.addEventListener("pointerdown", outside, true);
    doc.addEventListener("keydown", keys, true);
    if (back && root.contains(back) && back !== doc.body) m.querySelector("button:not([disabled])")?.focus({ preventScroll: true });
  }, 0);
  return { m, close };
}

/**
 * 보드 안 입력 창. fields: [{name, label, type: text|textarea|select|color|file, value, choices}]
 * 돌려주는 값: 입력값 객체 | null
 */
function modal({ title, icon = "fa-solid fa-pen", fields = [], submit = "저장", extra = "", className = "", onRender }) {
  return new Promise(resolve => {
    root.querySelector(".cb-modal")?.remove();
    const doc = root.ownerDocument;
    const box = doc.createElement("div");
    box.className = `cb-modal ${className}`;
    const field = f => {
      const id = `cb-f-${f.name}`;
      const v = esc(f.value ?? "");
      if (f.type === "textarea") return `<label for="${id}">${esc(f.label)}</label><textarea id="${id}" name="${f.name}" rows="${f.rows ?? 5}">${v}</textarea>`;
      if (f.type === "select") return `<label for="${id}">${esc(f.label)}</label><select id="${id}" name="${f.name}">${Object.entries(f.choices).map(([k, l]) =>
        `<option value="${esc(k)}" ${k === f.value ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
      if (f.type === "swatch") return `<label>${esc(f.label)}</label><div class="cb-swatches">${f.choices.map(c =>
        `<label style="--sw:${c}"><input type="radio" name="${f.name}" value="${c}" ${c === f.value ? "checked" : ""}><span></span></label>`).join("")}</div>`;
      if (f.type === "color") {
        const custom = f.value && !f.choices.includes(f.value);
        return `<label>${esc(f.label)}</label><div class="cb-swatches">
          <label class="is-none" title="기본"><input type="radio" name="${f.name}" value="" ${!f.value ? "checked" : ""}><span></span></label>
          ${f.choices.map(c => `<label style="--sw:${c}"><input type="radio" name="${f.name}" value="${c}" ${c === f.value ? "checked" : ""}><span></span></label>`).join("")}
          <label class="is-custom" title="직접 고르기" ${custom ? `style="--swc:${v}"` : ""}><input type="radio" name="${f.name}" value="${custom ? v : "#888888"}" ${custom ? "checked" : ""}><span></span><input type="color" value="${custom ? v : "#888888"}" data-color-for="${f.name}"></label></div>`;
      }
      if (f.type === "file") return `<label for="${id}">${esc(f.label)}</label><div class="cb-filepick"><input id="${id}" type="text" name="${f.name}" value="${v}" placeholder="그림 주소">
        <button type="button" data-pick="${f.name}" title="파일 고르기"><i class="fa-solid fa-folder-open"></i></button></div>`;
      return `<label for="${id}">${esc(f.label)}</label><input id="${id}" type="text" name="${f.name}" value="${v}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""}>`;
    };
    box.innerHTML = `<form class="cb-modal__panel cc-ui">
      <header><i class="${icon}"></i><h3>${esc(title)}</h3></header>
      <div class="cb-modal__body">${fields.map(field).join("")}${extra}</div>
      <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary">${esc(submit)}</button></footer>
    </form>`;
    root.append(box);
    const form = box.querySelector("form");
    const done = v => { box.remove(); resolve(v); };
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      const out = {};
      for (const el of form.elements) {
        if (!el.name) continue;
        if (el.type === "radio" || el.type === "checkbox") { if (el.checked) out[el.name] = el.value; }
        else out[el.name] = el.value;
      }
      done(out);
    });
    box.querySelector("[data-cancel]").addEventListener("click", () => done(null));
    box.addEventListener("pointerdown", ev => { if (ev.target === box) done(null); });
    box.addEventListener("keydown", ev => { if (ev.key === "Escape") { ev.stopPropagation(); done(null); } });
    box.querySelectorAll("[data-pick]").forEach(b => b.addEventListener("click", () => {
      const input = form.elements[b.dataset.pick];
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      if (!FP) return;
      new FP({ type: "image", current: input.value, callback: path => { input.value = path; } }).render(true);
    }));
    box.querySelectorAll("[data-color-for]").forEach(inp => inp.addEventListener("input", () => {
      const lab = inp.closest("label");
      const radio = lab.querySelector("input[type=radio]");
      radio.value = inp.value;
      radio.checked = true;
      lab.style.setProperty("--swc", inp.value);
    }));
    onRender?.(box);
    form.querySelector("input, textarea, select")?.focus();
  });
}

/* ───────── 카드 만들기·고치기 ───────── */

function freeSpot(type) {
  const n = visibleCards().length;
  const vp = root.querySelector(".cb-viewport").getBoundingClientRect();
  const c = toStage(vp.left + vp.width / 2, vp.top + vp.height * 0.4);
  const k = n % 7;
  return {
    x: Math.round(Math.max(CORK.x + 20, Math.min(CORK.x + CORK.w - (SIZE[type] ?? 220) - 20, c.x - (SIZE[type] ?? 220) / 2 + (k - 3) * 34))),
    y: Math.round(Math.max(CORK.y + 30, Math.min(CORK.y + CORK.h - 200, c.y - 90 + (k % 3) * 26)))
  };
}
const topZ = () => Math.max(1, ...board.cards().map(c => c.z ?? 1)) + 1;
const randRot = () => Math.round((Math.random() * 6 - 3) * 10) / 10;

export async function createCard(data) {
  const id = newId();
  const spot = data.x != null ? {} : freeSpot(data.type);
  const card = {
    id, kind: "card", owner: me(), rot: randRot(), z: topZ(), w: SIZE[data.type] ?? 220,
    pin: { style: "pushpin", color: PIN_COLORS[visibleCards().length % PIN_COLORS.length] }, ...spot, ...data
  };
  await save(card);
  return card;
}

async function addNote() {
  const v = await modal({ title: "메모 붙이기", icon: "fa-solid fa-note-sticky", submit: "붙이기", fields: [
    { name: "title", label: "제목", value: "" },
    { name: "body", label: "내용", type: "textarea", value: "" },
    { name: "color", label: "종이 색", type: "swatch", choices: PAPER_COLORS, value: PAPER_COLORS[0] }
  ] });
  if (v) createCard({ type: "note", title: v.title, body: v.body, color: v.color });
}

async function addPicture(type = "image") {
  const v = await modal({ title: type === "map" ? "지도 붙이기" : "사진 붙이기", icon: type === "map" ? "fa-solid fa-map" : "fa-solid fa-image", submit: "붙이기", fields: [
    { name: "img", label: "그림", type: "file", value: "" },
    { name: "title", label: "설명", value: "" },
    { name: "type", label: "종류", type: "select", choices: { image: "사진", map: "지도" }, value: type }
  ], extra: `<button type="button" class="cb-modal__local" data-local-file><i class="fa-solid fa-upload"></i> 내 컴퓨터에서 파일 고르기 (그림·GIF·PDF)</button>
    <input type="file" accept="image/*,application/pdf,.pdf" multiple hidden data-local-input>
    <p class="cb-modal__hint">더 빠른 방법: 파일을 보드 위로 끌어다 놓거나, 복사한 그림을 보드 위에서 Ctrl+V로 붙여넣어도 돼요.</p>`,
  onRender: box => {
    const input = box.querySelector("[data-local-input]");
    box.querySelector("[data-local-file]").addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      const files = [...input.files];
      if (!files.length) return;
      box.querySelector("[data-cancel]").click();
      board.placeFiles?.(files);
    });
  } });
  if (v && v.img) createCard({ type: v.type, img: v.img, title: v.title });
}

async function importNotes() {
  const mine = game.settings.get(MODULE_ID, "notes") ?? [];
  if (!mine.length) return ui.notifications.info("가져올 내 메모가 없어요. 기록 > 새 메모로 먼저 적어 보세요.");
  const v = await modal({ title: "내 메모 가져오기", icon: "fa-solid fa-file-import", submit: "보드에 붙이기",
    extra: `<p class="cb-modal__hint">고른 메모를 보드에 복사해 붙여요. 붙인 카드는 모두가 볼 수 있어요.</p>
      <div class="cb-checks__all"><button type="button" data-check-all><i class="fa-solid fa-check-double"></i> 모두 선택</button></div>
      <div class="cb-checks">${mine.map(n => `<label><input type="checkbox" name="n_${n.id}"> ${esc(n.title || "메모")} <small>${esc((n.text ?? "").slice(0, 30))}</small></label>`).join("")}</div>`,
    onRender: box => {
      const btn = box.querySelector("[data-check-all]");
      const boxes = () => [...box.querySelectorAll(".cb-checks input[type=checkbox]")];
      const sync = () => { const all = boxes().every(x => x.checked); btn.innerHTML = all ? `<i class="fa-solid fa-xmark"></i> 모두 해제` : `<i class="fa-solid fa-check-double"></i> 모두 선택`; };
      btn.addEventListener("click", () => { const all = boxes().every(x => x.checked); boxes().forEach(x => { x.checked = !all; }); sync(); });
      box.querySelector(".cb-checks").addEventListener("change", sync);
    } });
  if (!v) return;
  for (const n of mine) if (v[`n_${n.id}`] === "on") await createCard({ type: "note", title: n.title, body: n.text, color: n.color && PAPER_COLORS.includes(n.color) ? n.color : PAPER_COLORS[0] });
}

async function editCard(c) {
  if (c.flipped && FLIPPABLE.has(c.type)) return editBack(c);
  if (c.type === "doc") return parts.find(p => p.editDoc)?.editDoc(c);
  const fields = [{ name: "title", label: c.type === "note" ? "제목" : "설명", value: c.title ?? "" }];
  if (c.type === "note" || c.type === "handout") fields.push({ name: "body", label: "내용", type: "textarea", value: c.body ?? "" });
  if (c.type === "image" || c.type === "map" || c.type === "handout") fields.push({ name: "img", label: "그림", type: "file", value: c.img ?? "" });
  if (c.type === "note") fields.push({ name: "color", label: "종이 색", type: "swatch", choices: PAPER_COLORS, value: c.color });
  const v = await modal({ title: `${TYPE_LABEL[c.type]} 고치기`, fields });
  if (v) save({ id: c.id, ...v });
}

async function editBack(c) {
  const v = await modal({ title: "뒷면 메모", icon: "fa-solid fa-rotate", fields: [{ name: "back", label: "뒷면에 적을 내용", type: "textarea", value: c.back ?? "", rows: 6 }] });
  if (v) save({ id: c.id, back: v.back });
}
function flipCard(c) {
  save({ id: c.id, flipped: !c.flipped });
}

/** 숨기기·공개: 공개하는 순간 플레이어 화면에 쾅 붙는다 */
function setSecret(ids, hide) {
  const now = Date.now();
  saveMany(ids.map(id => ({ op: "upsert", item: { id, hidden: hide, ...(hide ? {} : { revealAt: now }) } })));
  if (!hide) ui.notifications.info(`카드 ${ids.length}장을 플레이어에게 공개했어요.`);
}
/** 여러 장 한꺼번에 떼기 (걸린 실도 함께) */
async function deleteCards(ids) {
  const list = ids.map(id => board.item(id)).filter(c => c && canDelete(c));
  if (!list.length) return;
  const ok = await modal({ title: "카드 떼기", icon: "fa-solid fa-trash", submit: "떼어 내기",
    extra: `<p class="cb-modal__hint">고른 카드 ${list.length}장을 떼어 낼까요? 걸린 실도 함께 걷혀요. Ctrl+Z로 되돌릴 수 있어요.</p>` });
  if (!ok) return;
  const links = board.items().filter(i => i.kind === "link");
  const ids2 = new Set(list.map(c => c.id));
  const gone = new Set();
  const hits = end => { const e = parseEnd(end); return ids2.has(e.card) || gone.has(e.link); };
  let grew = true;
  while (grew) { grew = false; for (const l of links) if (!gone.has(l.id) && (hits(l.a) || hits(l.b))) { gone.add(l.id); grew = true; } }
  selected.clear();
  return saveMany([...[...gone].map(id => ({ op: "remove", id })), ...list.map(c => ({ op: "remove", id: c.id }))]);
}

async function deleteCard(c) {
  const ok = await modal({ title: "카드 떼기", icon: "fa-solid fa-trash", submit: "떼어 내기",
    extra: `<p class="cb-modal__hint">'${esc(c.title || TYPE_LABEL[c.type])}' 카드를 보드에서 떼어 낼까요? 이 카드에 걸린 실도 함께 걷혀요. Ctrl+Z로 바로 되돌릴 수 있고, GM은 7일 안에 휴지통에서 꺼낼 수 있어요.</p>` });
  if (!ok) return;
  const links = board.items().filter(i => i.kind === "link");
  const gone = new Set();
  const hits = end => endsCards(links, end).includes(c.id) && (parseEnd(end).card === c.id || gone.has(parseEnd(end).link));
  let grew = true;
  while (grew) { grew = false; for (const l of links) if (!gone.has(l.id) && (hits(l.a) || hits(l.b))) { gone.add(l.id); grew = true; } }
  return saveMany([...[...gone].map(id => ({ op: "remove", id })), { op: "remove", id: c.id }]);
}

function cardMenu(c, ev) {
  const size = c.w || SIZE[c.type];
  const { m, close } = popMenu(`
    <button type="button" data-act="edit"><i class="fa-solid fa-pen"></i> 고치기</button>
    <button type="button" data-act="front"><i class="fa-solid fa-layer-group"></i> 맨 앞으로</button>
    ${FLIPPABLE.has(c.type) ? `<button type="button" data-act="flip"><i class="fa-solid fa-rotate"></i> ${c.flipped ? "앞면 보기" : "뒤집어 뒷면 보기"}</button>
    <button type="button" data-act="back"><i class="fa-solid fa-pen-fancy"></i> 뒷면 메모 쓰기</button>` : ""}
    ${c.type === "image" || c.type === "map" ? `<button type="button" data-act="bare"><i class="fa-solid ${c.bare ? "fa-border-all" : "fa-border-none"}"></i> ${c.bare ? "테두리(프레임) 다시 두르기" : "테두리(프레임) 없애기"}</button>` : ""}
    ${c.sheets?.length ? `<button type="button" data-act="sheets"><i class="fa-solid fa-copy"></i> 덧붙인 종이 ${c.sheets.length}장 보기</button>` : ""}
    <div class="crafter-note-menu__label">크기</div>
    <div class="cb-menu__row">${[["작게", 0.75], ["보통", 1], ["크게", 1.4]].map(([l, k]) =>
      `<button type="button" data-size="${Math.round((SIZE[c.type] ?? 220) * k)}" class="${Math.round((SIZE[c.type] ?? 220) * k) === size ? "is-on" : ""}">${l}</button>`).join("")}</div>
    <div class="crafter-note-menu__label">압정 모양</div>${pinStylePicker(c.pin?.style ?? "pushpin", c.pin?.color ?? PIN_COLORS[0])}
    <div class="crafter-note-menu__label">압정 색</div>${pinColorPicker(c.pin?.color)}
    ${parts.map(p => p.cardMenu?.(c) ?? "").join("")}
    ${game.user.isGM ? `<button type="button" data-act="secret"><i class="fa-solid ${c.hidden ? "fa-eye" : "fa-eye-slash"}"></i> ${c.hidden ? "플레이어에게 공개하기" : "플레이어에게 숨기기"}</button>` : ""}
    ${selected.size > 1 && selected.has(c.id) ? `<button type="button" data-act="delsel" class="is-danger"><i class="fa-solid fa-trash"></i> 고른 카드 ${selected.size}장 떼어 내기</button>` : ""}
    ${canDelete(c) ? `<button type="button" data-act="delete" class="is-danger"><i class="fa-solid fa-trash"></i> 떼어 내기</button>` : ""}`, ev.clientX, ev.clientY);
  m.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.dataset.size) save({ id: c.id, w: Number(b.dataset.size) });
    else if (b.dataset.pin) save({ id: c.id, pin: { ...(c.pin ?? {}), color: b.dataset.pin } });
    else if (b.dataset.pinstyle) save({ id: c.id, pin: { ...(c.pin ?? {}), style: b.dataset.pinstyle } });
    else if (b.dataset.act === "edit") editCard(c);
    else if (b.dataset.act === "front") save({ id: c.id, z: topZ() });
    else if (b.dataset.act === "sheets") openSheets(c);
    else if (b.dataset.act === "bare") save({ id: c.id, bare: !c.bare });
    else if (b.dataset.act === "flip") flipCard(c);
    else if (b.dataset.act === "back") editBack(c);
    else if (b.dataset.act === "delete") deleteCard(c);
    else if (b.dataset.act === "delsel") deleteCards([...selected]);
    else if (b.dataset.act === "secret") setSecret([...(selected.has(c.id) ? selected : [c.id])], !c.hidden);
    else for (const p of parts) p.onCardMenu?.(b, c);
  });
}

function stringMenu(l, ev) {
  sway.pluck(l.id, 8);
  live({ op: "pluck", id: l.id }, true);
  scheduleRender();
  const { m, close } = popMenu(`<div class="crafter-note-menu__label">실 색 · 실을 끌면 그 자리에서 새 실이 나와요</div>
    <div class="crafter-note-menu__colors">${STRING_COLORS.map(c => `<button type="button" data-string="${c}" style="--sw:${c}" class="${l.color === c ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}</div>
    <button type="button" data-tag><i class="fa-solid fa-tag"></i> ${l.tag?.text ? "라벨 고치기" : "라벨 달기"}</button>
    ${l.tag?.text ? `<button type="button" data-untag><i class="fa-solid fa-tag"></i> 라벨 떼기</button>` : ""}
    <button type="button" data-cut class="is-danger"><i class="fa-solid fa-scissors"></i> 실 끊기</button>`, ev.clientX, ev.clientY + 8);
  m.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.dataset.string) { game.settings.set(MODULE_ID, LAST_STRING, b.dataset.string); save({ id: l.id, color: b.dataset.string }); }
    else if (b.hasAttribute("data-cut")) cutLink(l.id);
    else if (b.hasAttribute("data-tag")) editTag(l, ev);
    else if (b.hasAttribute("data-untag")) save({ id: l.id, tag: null });
  });
}

/** 실 라벨 고치기: 글자, 종류, 라벨 색, 글자 색 */
async function editTag(l, ev) {
  const cur = tagOf(l) ?? { text: "", style: "tag", bg: "", fg: "", t: 0.5 };
  const v = await modal({ title: "실 라벨", icon: "fa-solid fa-tag", fields: [
    { name: "text", label: "글자", value: cur.text, placeholder: "예: 같은 날 목격, 돈 거래, ?" },
    { name: "style", label: "종류", type: "select", choices: Object.fromEntries(Object.entries(TAG_STYLES).map(([k, s]) => [k, s.label])), value: cur.style },
    { name: "bg", label: "라벨 색 (비우면 종류 기본색)", type: "color", choices: TAG_COLORS, value: l.tag?.bg ?? "" },
    { name: "fg", label: "글자 색", type: "color", choices: TAG_INKS, value: l.tag?.fg ?? "" }
  ] });
  if (!v) return;
  if (!v.text.trim()) return save({ id: l.id, tag: null });
  save({ id: l.id, tag: { text: v.text.trim().slice(0, 40), style: v.style, bg: v.bg || "", fg: v.fg || "", t: cur.t } });
}

/** 라벨을 끌면 실을 따라 미끄러진다. 거의 안 움직였으면 고치기 */
/** 이름표를 끄는 동안의 위치(저장된 항목은 건드리지 않는다) */
const tagDrag = new Map();
function startTag(ev, id) {
  const l = board.item(id);
  if (!l) return;
  ev.preventDefault();
  const x0 = ev.clientX, y0 = ev.clientY;
  let moved = false, t = tagOf(l)?.t ?? 0.5;
  track(ev, e => {
    if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 5) return;
    moved = true;
    const g = geo.get(id);
    if (!g) return;
    t = Math.min(0.92, Math.max(0.08, nearestT(g.a, g.c, g.b, toStage(e.clientX, e.clientY)).t));
    if (board.item(id)?.tag) { tagDrag.set(id, t); sway.pluck(id, 2); scheduleRender(); }
  }, () => {
    const cur = board.item(id);
    tagDrag.delete(id);
    if (!moved) return editTag(cur ?? l, ev);
    if (cur?.tag) save({ id, tag: { ...cur.tag, t } });
    else scheduleRender();
  });
}

async function cutLink(id) {
  const links = board.items().filter(i => i.kind === "link");
  const gone = new Set([id].flat());
  let grew = true;
  while (grew) { grew = false; for (const l of links) if (!gone.has(l.id) && [l.a, l.b].some(e => gone.has(parseEnd(e).link))) { gone.add(l.id); grew = true; } }
  return saveMany([...gone].map(g => ({ op: "remove", id: g })));
}

/* ───────── 끌기: 카드 이동, 실 긋기, 화면 이동 ───────── */

function onPointerDown(ev) {
  if (ev.button === 2 && !ev.target.closest(".cb-menu, .cb-modal, .cb-toolbar, .cb-viewers, .cb-overlay")) return startSlash(ev);
  if (ev.button !== 0 && ev.button !== 1) return;
  const t = ev.target;
  if (t.closest(".cb-menu, .cb-modal, .cb-toolbar, .cb-viewers, .cb-overlay")) return;
  for (const p of parts) if (p.capturePointer?.(ev, board)) return;
  if (t.closest("[data-open-doc]")) return openDoc(t.closest(".cb-card")?.dataset.id);
  if (t.closest("[data-flip]")) { const c = board.item(t.closest(".cb-card")?.dataset.id); if (c) flipCard(c); return; }
  if (t.closest("[data-note-page]")) { turnPage(t.closest("[data-note-page]")); return; }
  if (t.closest("[data-sheets]")) { const c = board.item(t.closest(".cb-card")?.dataset.id); if (c) openSheets(c); return; }
  const edge = t.closest(".cb-card > .cb-edge");
  if (edge && ev.button === 0) return startResize(ev, edge.closest(".cb-card").dataset.id, edge.dataset.edge);
  const tagEl = t.closest(".cb-tag");
  if (tagEl && ev.button === 0) return startTag(ev, tagEl.dataset.tag);
  const pin = t.closest(".cb-pin");
  if (pin && ev.button === 0) return startString(ev, { card: pin.dataset.id });
  const str = t.closest(".cs-line[data-link]");
  if (str && ev.button === 0) return startString(ev, { link: str.dataset.link });
  const cardEl = t.closest(".cb-card");
  if (cardEl && ev.button === 0) return startMove(ev, cardEl.dataset.id);
  for (const p of parts) if (p.pointerDown?.(ev, board)) return;
  if (ev.shiftKey && ev.button === 0) return startBand(ev);
  if (selected.size) { selected.clear(); scheduleRender(); }
  startPan(ev);
}

/* 오른쪽 단추를 누른 채 그으면 지나간 길에 닿은 실이 끊긴다. 끌지 않고 떼면 원래대로 오른쪽 클릭 메뉴. */
let slashed = 0, rightHeld = false, pendingMenu = null, replaying = false;
/** macOS·Linux는 오른쪽 단추를 누르는 순간 메뉴 이벤트가 오므로, 누르고 있는 동안 온 메뉴는 뗄 때까지 미룬다 */
function holdMenu(ev) {
  if (replaying || !rightHeld) return;
  ev.preventDefault();
  ev.stopPropagation();
  pendingMenu = { target: ev.target, x: ev.clientX, y: ev.clientY };
}
function startSlash(ev) {
  const doc = root.ownerDocument;
  rightHeld = true; pendingMenu = null;
  const sx = ev.clientX, sy = ev.clientY;
  let on = false, last = { x: sx, y: sy }, trail = null, lines = null;
  const gone = new Set();
  // 실을 화면 좌표의 꺾은선으로 (시작할 때 한 번)
  const sample = () => [...root.querySelectorAll(".cs-line[data-link]")].map(g => {
    const l = board.item(g.dataset.link), path = g.querySelector(".cs-base") ?? g.querySelector("path");
    if (!l || !path?.getTotalLength || !mayEdit(l, "remove")) return null;
    const L = path.getTotalLength(), m = path.getScreenCTM(), n = Math.max(2, Math.ceil(L * view.s / 8));
    const pts = [];
    for (let i = 0; i <= n; i++) { const p = path.getPointAtLength(L * i / n); pts.push({ x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f }); }
    return { id: l.id, el: g, pts };
  }).filter(Boolean);
  const cross = (a, b, c, d) => {
    const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  };
  track(ev, e => {
    const q = { x: e.clientX, y: e.clientY };
    if (!on) {
      if (Math.hypot(q.x - sx, q.y - sy) < 6) return;
      on = true; lines = sample();
      root.classList.add("is-slashing");
      trail = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      trail.setAttribute("class", "cb-slash");
      trail.innerHTML = `<polyline points="${sx},${sy}"/>`;
      doc.body.append(trail);
    }
    const pl = trail.firstElementChild;
    pl.setAttribute("points", `${pl.getAttribute("points")} ${q.x},${q.y}`);
    for (const l of lines) if (!gone.has(l.id)) for (let i = 1; i < l.pts.length; i++) if (cross(last, q, l.pts[i - 1], l.pts[i])) { gone.add(l.id); l.el.classList.add("is-slashed"); break; }
    last = q;
  }, () => {
    root.classList.remove("is-slashing");
    rightHeld = false;
    const menu = pendingMenu;
    pendingMenu = null;
    if (!on) {
      if (menu?.target.isConnected) {
        replaying = true;
        try { menu.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: menu.x, clientY: menu.y, button: 2 })); }
        finally { replaying = false; }
      }
      return;
    }
    slashed = Date.now();
    trail.classList.add("is-done");
    setTimeout(() => trail.remove(), 250);
    if (gone.size) cutLink([...gone]);
  });
}

function track(ev, move, up) {
  const w = root.ownerDocument.defaultView;
  const mv = e => move(e);
  const end = e => { w.removeEventListener("pointermove", mv); w.removeEventListener("pointerup", end); w.removeEventListener("pointercancel", end); up(e); };
  w.addEventListener("pointermove", mv);
  w.addEventListener("pointerup", end);
  w.addEventListener("pointercancel", end);
}

function startPan(ev) {
  const sx = ev.clientX, sy = ev.clientY, px = view.px, py = view.py;
  root.classList.add("is-panning");
  track(ev, e => { view.px = px + e.clientX - sx; view.py = py + e.clientY - sy; applyView(); }, () => root.classList.remove("is-panning"));
}

function startMove(ev, id) {
  const c = board.item(id);
  if (!c) return;
  ev.preventDefault();
  // Shift+클릭: 고르기에 넣고 빼기
  if (ev.shiftKey) { if (selected.has(id)) selected.delete(id); else selected.add(id); scheduleRender(); return; }
  if (selected.size > 1 && selected.has(id)) return startGroupMove(ev, [...selected]);
  if (selected.size) { selected.clear(); scheduleRender(); }
  const start = toStage(ev.clientX, ev.clientY);
  const p0 = pos(c);
  let moved = false;
  let target = null;
  // 꾹 누르기(0.55초)로도 메뉴: 오른쪽 클릭이 없는 터치 화면을 위해
  let held = false, stuck = false;
  const hold = setTimeout(() => { held = true; cardMenu(c, ev); }, 550);
  track(ev, e => {
    if (held || stuck) return;
    const p = toStage(e.clientX, e.clientY);
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) * view.s < 4) return;
    clearTimeout(hold);
    if (!moved && !mayEdit(c)) { stuck = true; warnLocked(); return; }
    moved = true;
    const x = Math.round(Math.max(-40, Math.min(W - 60, p0.x + p.x - start.x)));
    const y = Math.round(Math.max(10, Math.min(H - 60, p0.y + p.y - start.y)));
    overrides.set(id, { x, y, t: Date.now(), dragging: true });
    if (!lifted.has(id)) { lifted.add(id); live({ op: "grab", id }, true); }
    live({ op: "move", id, x, y });
    const next = dropTarget(p, c);
    if (next?.key !== target?.key) { target?.part.highlight?.(null, board); next?.part.highlight?.(next, board); target = next; }
    scheduleRender();
  }, async e => {
    clearTimeout(hold);
    if (held) return;
    if (!moved) return;
    const o = overrides.get(id);
    lifted.delete(id);
    // 타자기처럼 카드가 제자리로 돌아가는 곳이면 위치는 보내지 않는다
    live({ op: "release", id, ...(target?.returnCard ? {} : { x: o.x, y: o.y }) }, true);
    target?.part.highlight?.(null, board);
    if (target) {
      // 놓은 자리에서 들어가는 연출이 시작되도록 위치를 잠깐 붙잡아 둔다
      overrides.set(id, { x: o.x, y: o.y, t: Date.now() });
      scheduleRender();
      return target.part.drop(target, c, toStage(e.clientX, e.clientY), board);
    }
    overrides.set(id, { x: o.x, y: o.y, t: Date.now() });
    save({ id, x: o.x, y: o.y, z: topZ() });
    scheduleRender();
    press(id);
  });
}

/** 고른 카드를 한꺼번에 옮긴다 (서랍·서류 더미에는 함께 넣고, 타자기는 한 장씩) */
function startGroupMove(ev, ids) {
  const cards = ids.map(i => board.item(i)).filter(Boolean);
  const start = toStage(ev.clientX, ev.clientY);
  const p0 = new Map(cards.map(c => [c.id, pos(c)]));
  let moved = false, stuck = false;
  let target = null;   // 서랍·서류 더미 같은 보관함 위에 놓으면 고른 카드를 모두 넣는다(타자기는 한 장씩이라 제외)
  track(ev, e => {
    if (stuck) return;
    const p = toStage(e.clientX, e.clientY);
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) * view.s < 4) return;
    if (!moved && cards.some(c => !mayEdit(c))) { stuck = true; warnLocked(); return; }
    moved = true;
    for (const c of cards) {
      const o = p0.get(c.id);
      const x = Math.round(Math.max(-40, Math.min(W - 60, o.x + p.x - start.x)));
      const y = Math.round(Math.max(10, Math.min(H - 60, o.y + p.y - start.y)));
      overrides.set(c.id, { x, y, t: Date.now(), dragging: true });
      if (!lifted.has(c.id)) { lifted.add(c.id); live({ op: "grab", id: c.id }, true); }
      live({ op: "move", id: c.id, x, y });
    }
    const found = dropTarget(p, cards[0]);
    const next = found?.container && cards.every(c => c.kind === "card") ? found : null;
    if (next?.key !== target?.key) { target?.part.highlight?.(null, board); next?.part.highlight?.(next, board); target = next; }
    scheduleRender();
  }, () => {
    if (!moved) return;
    target?.part.highlight?.(null, board);
    const ops = [];
    let z = topZ();
    const inAt = Date.now();
    for (const [i, c] of cards.entries()) {
      const o = overrides.get(c.id);
      lifted.delete(c.id);
      if (!o) continue;
      live({ op: "release", id: c.id, x: o.x, y: o.y }, true);
      overrides.set(c.id, { x: o.x, y: o.y, t: Date.now() });
      ops.push({ op: "upsert", item: target ? { id: c.id, x: o.x, y: o.y, in: target.container, inAt: inAt + i } : { id: c.id, x: o.x, y: o.y, z: z++ } });
    }
    if (target) selected.clear();
    saveMany(ops);
    scheduleRender();
  });
}

/** Shift+빈 곳 끌기: 네모 안의 카드를 고른다 */
function startBand(ev) {
  const host = root.querySelector(".crafter-board");
  const hr = host.getBoundingClientRect();
  const sx = ev.clientX, sy = ev.clientY;
  const band = root.ownerDocument.createElement("div");
  band.className = "cb-band";
  host.append(band);
  const rect = e => ({ l: Math.min(sx, e.clientX), t: Math.min(sy, e.clientY), r: Math.max(sx, e.clientX), b: Math.max(sy, e.clientY) });
  track(ev, e => {
    const q = rect(e);
    Object.assign(band.style, { left: `${q.l - hr.left}px`, top: `${q.t - hr.top}px`, width: `${q.r - q.l}px`, height: `${q.b - q.t}px` });
  }, e => {
    band.remove();
    const q = rect(e);
    if (q.r - q.l < 4 && q.b - q.t < 4) return;
    for (const el of root.querySelectorAll(".cb-cards > .cb-card:not(.is-stowing)")) {
      const r = el.getBoundingClientRect();
      if (r.left < q.r && r.right > q.l && r.top < q.b && r.bottom > q.t) selected.add(el.dataset.id);
    }
    scheduleRender();
  });
}

/* ───────── 키보드 ───────── */

const moveSave = new Map();   // 화살표로 옮긴 카드: 멈추면 저장
function onKeyDown(ev) {
  if (ev.target.closest(".cb-menu, .cb-modal, input, textarea, select, [contenteditable]")) return;
  const el = ev.target.closest(".cb-card");
  if (el) {
    const c = board.item(el.dataset.id);
    if (!c) return;
    const r = el.getBoundingClientRect();
    const fake = { clientX: r.left + r.width / 2, clientY: r.top + 20 };
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); editCard(c); }
    else if (ev.key === "ContextMenu" || (ev.key === "F10" && ev.shiftKey)) { ev.preventDefault(); cardMenu(c, fake); }
    else if ((ev.key === "Delete" || ev.key === "Backspace") && selected.size > 1 && selected.has(c.id)) { ev.preventDefault(); deleteCards([...selected]); }
    else if ((ev.key === "Delete" || ev.key === "Backspace") && canDelete(c)) { ev.preventDefault(); deleteCard(c); }
    else if (ev.key.startsWith("Arrow")) {
      ev.preventDefault();
      const step = ev.shiftKey ? 60 : 12;
      const p = pos(c);
      const x = Math.max(-40, Math.min(W - 60, p.x + (ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0)));
      const y = Math.max(10, Math.min(H - 60, p.y + (ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0)));
      overrides.set(c.id, { x, y, t: Date.now(), dragging: false });
      live({ op: "move", id: c.id, x, y });
      scheduleRender();
      clearTimeout(moveSave.get(c.id));
      moveSave.set(c.id, setTimeout(() => { moveSave.delete(c.id); save({ id: c.id, x, y }); live({ op: "release", id: c.id, x, y }, true); }, 450));
    }
    return;
  }
  if (ev.key === "Escape" && selected.size) { ev.preventDefault(); selected.clear(); scheduleRender(); return; }
  if ((ev.key === "Delete" || ev.key === "Backspace") && selected.size) { ev.preventDefault(); deleteCards([...selected]); return; }
  // 서랍·서류 더미·타자기·이름판: Enter/Space로 연다
  if (ev.key !== "Enter" && ev.key !== " ") return;
  for (const p of parts) if (p.activate?.(ev.target, board)) { ev.preventDefault(); return; }
}

/** 멀리서 볼 때 카드에 마우스를 잠시 올리거나 Tab으로 가면 크게 보여 준다 */
let peekTimer = 0;
function peek(el, focus = false) {
  root?.querySelector(".cb-peek")?.remove();
  if (!el || !root || (view.s >= 0.7 && !focus)) return;
  // 메뉴·확인 창·서랍이 떠 있을 때는 미리보기를 띄우지 않는다(지우기 단추를 가려서)
  if (root.querySelector(".cb-menu, .cb-modal, .cb-overlay")) return;
  const c = board.item(el.dataset.id);
  if (!c) return;
  const host = root.querySelector(".crafter-board");
  const hr = host.getBoundingClientRect(), r = el.getBoundingClientRect();
  const w = c.w || SIZE[c.type] || 220;
  const k = Math.min(1.1, 360 / w);
  const box = root.ownerDocument.createElement("div");
  box.className = "cb-peek";
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<div class="cb-card type-${c.type} ${c.flipped && FLIPPABLE.has(c.type) ? "is-flipped" : ""}" style="width:${w}px;--rot:0deg;transform:scale(${k});transform-origin:0 0">${cardHTML(c)}</div>`;
  host.append(box);
  const bw = w * k, bh = box.firstElementChild.offsetHeight * k;
  let x = r.right - hr.left + 14, y = r.top - hr.top;
  if (x + bw > hr.width - 8) x = r.left - hr.left - bw - 14;
  y = Math.max(8, Math.min(hr.height - bh - 8, y));
  Object.assign(box.style, { left: `${Math.max(8, x)}px`, top: `${y}px`, width: `${bw}px`, height: `${bh}px` });
}

/* ───────── GM: 잠금과 휴지통 ───────── */

function lockMenu(b) {
  const r = b.getBoundingClientRect();
  const cur = lockLevel();
  const { m, close } = popMenu(`<div class="crafter-note-menu__label">플레이어가 고칠 수 있는 범위</div>
    ${Object.entries(LOCKS).map(([k, l]) => `<button type="button" data-lock="${k}" class="${k === cur ? "is-on" : ""}"><i class="fa-solid ${k === "open" ? "fa-lock-open" : k === "own" ? "fa-user-lock" : "fa-lock"}"></i> ${l}</button>`).join("")}
    <p class="cb-menu__note">GM은 언제나 고칠 수 있어요. 포인터는 잠가도 쓸 수 있어요.</p>`, r.left, r.bottom + 6);
  m.addEventListener("click", ev => {
    const k = ev.target.closest("[data-lock]")?.dataset.lock;
    if (!k) return;
    close();
    save({ id: "board-config", kind: "config", ...(board.item("board-config") ?? {}), lock: k });
  });
}

function trashMenu(b) {
  const r = b.getBoundingClientRect();
  const list = getTrash(STORE).map((t, i) => ({ ...t, i })).filter(t => t.item?.kind === "card" && !board.item(t.item.id));
  const when = t => { const m = Math.round((Date.now() - t.deletedAt) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
  const { m, close } = popMenu(`<div class="crafter-note-menu__label">휴지통 · 떼어 낸 카드 (7일 보관)</div>
    ${list.length ? list.slice(0, 15).map(t => `<button type="button" data-restore="${t.i}" title="${esc(game.users.get(t.deletedBy)?.name ?? "")} · ${when(t)}"><i class="fa-solid fa-rotate-left"></i> ${esc((t.item.title || secrets()[t.item.id]?.title || TYPE_LABEL[t.item.type] || "카드").slice(0, 22))}${t.item.hidden ? " (숨김)" : ""} <small>${when(t)}</small></button>`).join("")
      : `<p class="cb-menu__note">비어 있어요.</p>`}
    ${list.length ? `<button type="button" data-empty class="is-danger"><i class="fa-solid fa-trash"></i> 휴지통 비우기</button>` : ""}`, r.left, r.bottom + 6);
  m.addEventListener("click", async ev => {
    const bt = ev.target.closest("button");
    if (!bt) return;
    close();
    if (bt.hasAttribute("data-empty")) {
      const ok = await modal({ title: "휴지통 비우기", icon: "fa-solid fa-trash", submit: "비우기", extra: `<p class="cb-modal__hint">휴지통의 카드 ${list.length}장을 영영 지울까요?</p>` });
      if (ok) emptyTrash(STORE);
    } else if (bt.dataset.restore) {
      if (await restoreTrash(STORE, Number(bt.dataset.restore))) ui.notifications.info("카드를 보드에 다시 붙였어요.");
    }
  });
}

function dropTarget(p, card) {
  for (const part of parts) {
    const t = part.dropTest?.(p, card, board);
    if (t) return { ...t, part };
  }
  return null;
}

function startString(ev, from) {
  ev.preventDefault();
  ev.stopPropagation();
  if (lockLevel() === "view" && !game.user.isGM) return warnLocked();
  const sx = ev.clientX, sy = ev.clientY;
  let fromEnd = from.card;
  if (from.link) {
    const g = geo.get(from.link);
    const t = g ? hitString(new Map([[from.link, g]]), toStage(sx, sy), 40 / view.s)?.t ?? 0.5 : 0.5;
    fromEnd = linkEnd(from.link, t);
  }
  const links = () => board.items().filter(i => i.kind === "link");
  const color = game.settings.get(MODULE_ID, LAST_STRING) || STRING_COLORS[0];
  drawing = { from: fromEnd, p: null, color, moved: false };
  let target = null;
  const clear = () => { root.querySelectorAll(".is-target").forEach(n => n.classList.remove("is-target")); };
  track(ev, e => {
    if (!drawing.moved && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) return;
    drawing.moved = true;
    root.classList.add("is-stringing");
    drawing.p = toStage(e.clientX, e.clientY);
    target = stringTarget(e, drawing.p, fromEnd, links());
    clear();
    if (target?.card) board.cardEl(target.card)?.classList.add("is-target");
    if (target?.link) root.querySelector(`.cs-line[data-link="${target.link}"]`)?.classList.add("is-target");
    live({ op: "draw", from: fromEnd, p: drawing.p, color });
    scheduleRender();
  }, () => {
    root.classList.remove("is-stringing");
    clear();
    const d = drawing;
    drawing = null;
    live({ op: "drawEnd" }, true);
    scheduleRender();
    if (!d.moved) {
      if (from.card) { const c = board.item(from.card); if (c) cardMenu(c, ev); }
      else { const l = board.item(from.link); if (l) stringMenu(l, ev); }
      return;
    }
    if (!target) return;
    const to = target.card ?? linkEnd(target.link, target.t);
    if (links().some(l => (l.a === fromEnd && l.b === to) || (l.a === to && l.b === fromEnd))) return;
    const id = newId();
    save({ id, kind: "link", a: fromEnd, b: to, color, owner: me() });
    setTimeout(() => { sway.pluck(id, 6); live({ op: "pluck", id, power: 6 }, true); scheduleRender(); }, 250);
  });
}

/** 실을 놓을 곳: 카드가 먼저, 없으면 가까운 실 (출발한 실과 그 실에 기댄 실, 같은 카드끼리는 빼고) */
function stringTarget(e, p, fromEnd, links) {
  const doc = root.ownerDocument;
  const els = typeof doc.elementsFromPoint === "function" ? doc.elementsFromPoint(e.clientX, e.clientY) : [];
  const cardEl = els.map(el => el.closest?.(".cb-card, .cb-pin")).find(Boolean);
  const from = parseEnd(fromEnd);
  if (cardEl && cardEl.dataset.id !== from.card) return { card: cardEl.dataset.id };
  const blocked = new Set(from.link ? [from.link] : []);
  const leans = (id, seen = new Set()) => {
    if (blocked.has(id)) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    const l = links.find(k => k.id === id);
    return !!l && [l.a, l.b].some(end => { const q = parseEnd(end); return q.link && leans(q.link, seen); });
  };
  const hit = hitString(geo, p, 14 / view.s, id => leans(id));
  if (!hit) return null;
  if (from.card && endsCards(links, linkEnd(hit.id, hit.t)).every(c => c === from.card)) return null;
  return { link: hit.id, t: hit.t };
}

async function openDoc(id) {
  const c = board.item(id);
  if (c?.pdf) return openPdf(c);
  if (!c?.uuid) return;
  const doc = await fromUuid(c.uuid).catch(() => null);
  if (!doc) return ui.notifications.warn("연결된 문서를 찾지 못했어요.");
  if (!doc.testUserPermission?.(game.user, "OBSERVER") && !game.user.isGM) return ui.notifications.warn("이 문서를 볼 권한이 없어요.");
  doc.sheet?.render(true);
}

/** 파일철에 덧붙인 종이 보기: 보드 위에서 바로 앞장(본문)과 덧붙인 종이를 나란히 펼쳐 읽는다. Esc·바탕 누르기로 닫는다 */
function openSheets(c) {
  if (!root) return;
  root.querySelector(".cb-sheetview")?.remove();
  const list = Array.isArray(c.sheets) ? c.sheets : [];
  const box = root.ownerDocument.createElement("div");
  box.className = "cb-sheetview";
  box.innerHTML = `<div class="cb-sheetview__panel cc-ui" role="dialog" aria-label="덧붙인 종이 보기">
      <header><i class="fa-solid fa-copy"></i><h3>${esc(c.title || TYPE_LABEL[c.type] || "")} · 종이 ${list.length + 1}장</h3>
        <button type="button" data-close class="is-primary">닫기</button></header>
      <div class="cb-sheetview__list">
        <figure><div class="cb-card type-${c.type}" style="width:${Math.min(320, c.w || SIZE[c.type] || 220)}px">${cardHTML(c)}</div><figcaption>앞장</figcaption></figure>
        ${list.map((sh, i) => `<figure><div class="cb-card type-note" style="width:${Math.min(320, sh.w || 240)}px">${noteHTML({ ...sh, color: sh.color || "#F4EBDD", h: 0 }, Math.min(320, sh.w || 240))}</div>
          <figcaption>${i + 2}번째${sh.at ? ` · ${new Date(sh.at).toLocaleDateString()}` : ""}</figcaption></figure>`).join("")}
      </div></div>`;
  root.append(box);
  const close = () => { box.remove(); root?.ownerDocument.removeEventListener("keydown", onKey, true); };
  const onKey = ev => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } };
  root.ownerDocument.addEventListener("keydown", onKey, true);
  box.addEventListener("pointerdown", ev => { if (ev.target === box) close(); });
  box.querySelector("[data-close]").addEventListener("click", close);
}

/** PDF 카드: 떠 있는 창 안에서 바로 읽는다(브라우저 PDF 보기). 안 보이면 새 창으로 */
/** 공유 저장에서 온 주소라 javascript: 같은 것을 막는다: http(s)·상대 경로·data:application/pdf·blob만 연다 */
const safePdf = u => (/^(https?:\/\/|blob:|data:application\/pdf[;,])/i.test(u) || /^(?![a-z][a-z0-9+.-]*:)[^\s]+$/i.test(u)) ? u : "";

function openPdf(c) {
  const src = safePdf(String(c.pdf ?? "").trim());
  if (!src) return ui.notifications?.warn("열 수 없는 PDF 주소예요.");
  const win = floatingWindow({ id: `crafter-pdf-${c.id}`, title: c.title || "PDF 문서", icon: "fa-solid fa-file-pdf", w: 720, h: Math.min(900, window.innerHeight - 60), className: "crafter-pdfview" });
  win.body.innerHTML = `<iframe src="${esc(src)}" title="${esc(c.title || "PDF 문서")}"></iframe>
    <p class="crafter-pdfview__alt">안 보이면 <a href="${esc(src)}" target="_blank" rel="noopener">새 창으로 열기</a></p>`;
}

/* ───────── Foundry 문서 끌어다 놓기 → 핸드아웃 ───────── */

async function onDrop(ev) {
  ev.preventDefault();
  let data = null;
  try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
  if (!data?.uuid) return;
  const doc = await fromUuid(data.uuid).catch(() => null);
  if (!doc) return;
  const p = toStage(ev.clientX, ev.clientY);
  const img = doc.img ?? doc.thumbnail ?? doc.texture?.src ?? (doc.pages?.contents?.find(pg => pg.type === "image")?.src) ?? null;
  const icon = { JournalEntry: "fa-solid fa-book-open", JournalEntryPage: "fa-solid fa-file-lines", Actor: "fa-solid fa-user", Item: "fa-solid fa-suitcase",
    Scene: "fa-solid fa-map", RollTable: "fa-solid fa-table-list", Playlist: "fa-solid fa-music" }[doc.documentName] ?? "fa-solid fa-book-open";
  const type = doc.documentName === "Scene" && img ? "map" : "handout";
  createCard({ type, title: doc.name, uuid: data.uuid, img: img && !String(img).includes("mystery-man") ? img : null, icon,
    x: Math.round(p.x - (SIZE[type] ?? 220) / 2), y: Math.round(p.y - 30) });
}

/* ───────── 창 ───────── */

export function openBoard() {
  if (!isEnabled(FEATURE)) return;
  const existing = byId(WIN_ID);
  if (existing) { existing.querySelector(".crafter-window__close")?.click(); return; }
  const side = document.getElementById("sidebar")?.getBoundingClientRect();
  const right = side && side.width && side.left > window.innerWidth / 2 ? side.left : window.innerWidth;
  win = floatingWindow({
    id: WIN_ID, title: "수사 보드", icon: "fa-solid fa-thumbtack", className: "crafter-board-window",
    x: 10, y: 10, w: Math.max(640, right - 20), h: Math.max(420, window.innerHeight - 20),
    onClose: () => { removeTips(root); closeTutorial(); selected.clear(); live({ op: "bye" }, true); parts.forEach(p => p.onClose?.()); root = null; win = null; }
  });
  root = win.el;
  installTips(root);
  // 손글씨 글꼴이 늦게 오면 메모지 쪽 나누기를 다시 한다
  root.ownerDocument.fonts?.ready?.then(() => root && fitNotes(root));
  root.classList.add("is-entering");
  setTimeout(() => root?.classList.remove("is-entering"), 600);
  win.body.innerHTML = `<div class="crafter-board">
    <div class="cb-toolbar">
      <div class="cb-toolgroup" data-group="add" role="group" aria-label="붙이기">
        <button type="button" data-add="note"><i class="fa-solid fa-note-sticky"></i> 메모</button>
        <button type="button" data-add="image"><i class="fa-solid fa-image"></i> 사진·지도</button>
        <button type="button" data-add="import"><i class="fa-solid fa-paste"></i> 내 메모 가져오기</button>
      </div>
      <div class="cb-toolgroup" data-group="tool" role="group" aria-label="도구"></div>
      <div class="cb-toolgroup" data-group="room" role="group" aria-label="방 꾸미기"></div>
      ${game.user.isGM ? `<div class="cb-toolgroup" data-group="gm" role="group" aria-label="GM">
        <button type="button" data-lock-menu><i class="fa-solid fa-lock"></i> 잠금</button>
        <button type="button" data-trash><i class="fa-solid fa-trash-can-arrow-up"></i> 휴지통</button>
      </div>` : `<span class="cb-lockchip" hidden title="GM이 보드 고치기를 제한했어요"><i class="fa-solid fa-lock"></i> </span>`}
    </div>
    <div class="cb-zoom" role="group" aria-label="확대·축소">
      <button type="button" data-zoom="out" title="축소 (휠을 아래로)" aria-label="축소"><i class="fa-solid fa-minus"></i></button>
      <button type="button" data-view="fit" class="cb-zoom__pct" title="보드 전체 보기" aria-label="보드 전체 보기">100%</button>
      <button type="button" data-zoom="in" title="확대 (휠을 위로)" aria-label="확대"><i class="fa-solid fa-plus"></i></button>
    </div>
    <div class="cb-viewers" aria-label="지금 보드를 보는 사람"></div>
    <div class="cb-viewport">
      <div class="cb-stage" style="width:${W}px;height:${H}px">
        <div class="cb-wall"></div>
        <div class="cb-floor" aria-hidden="true"></div>
        <div class="cb-blinds" aria-hidden="true"></div>
        <div class="cb-cork" style="left:${CORK.x}px;top:${CORK.y}px;width:${CORK.w}px;height:${CORK.h}px"><div class="cb-plaque" hidden></div></div>
        <svg class="cb-ink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"></svg>
        <div class="cb-furniture"></div>
        <div class="cb-fade" aria-hidden="true"></div>
        <div class="cb-cards"></div>
        <svg class="cb-strings" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"></svg>
        <div class="cb-tags"></div>
        <div class="cb-pins"></div>
      </div>
    </div>
    <button type="button" class="cb-help" data-help title="사용법 보기" aria-label="사용법 보기">?</button>
    ${hasGM() ? "" : `<div class="cb-banner"><i class="fa-solid fa-circle-info"></i> GM이 접속해 있지 않아 지금은 보기만 할 수 있어요.</div>`}
  </div>`;
  buildToolbar(root.querySelector(".cb-toolbar"));
  root.querySelector(".cb-zoom").addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.zoom === "in") zoomStep(1.25);
    else if (b.dataset.zoom === "out") zoomStep(1 / 1.25);
    else fitView();
  });
  const vp = root.querySelector(".cb-viewport");
  root.querySelector("[data-help]").addEventListener("click", () => openTutorial(root.querySelector(".crafter-board"), { fit: fitView }));
  vp.addEventListener("pointerdown", onPointerDown);
  vp.addEventListener("wheel", ev => { ev.preventDefault(); zoomAt(ev.clientX, ev.clientY, ev.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
  vp.addEventListener("contextmenu", holdMenu, true);
  vp.addEventListener("contextmenu", ev => {
    ev.preventDefault();
    if (Date.now() - slashed < 400) return;   // 오른쪽으로 그어 실을 끊은 직후에는 메뉴를 띄우지 않는다
    const el = ev.target.closest(".cb-card");
    const c = el && board.item(el.dataset.id);
    if (c) cardMenu(c, ev);
  });
  vp.tabIndex = -1;
  vp.addEventListener("pointerdown", ev => { if (ev.target === vp || !ev.target.closest("input, textarea, select, [contenteditable], .cb-card")) vp.focus({ preventScroll: true }); });
  vp.addEventListener("keydown", onKeyDown);
  root.addEventListener("keydown", ev => {
    if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey || ev.altKey || ev.key.toLowerCase() !== "z") return;
    if (ev.target.closest?.("input, textarea, select, [contenteditable]")) return;
    ev.preventDefault();
    ev.stopPropagation();
    undo();
  });
  vp.addEventListener("focusin", ev => { const el = ev.target.closest?.(".cb-card"); if (el && view.s < 0.7) peek(el, true); });
  vp.addEventListener("focusout", ev => { if (ev.target.closest?.(".cb-card")) peek(null); });
  vp.addEventListener("pointerover", ev => {
    const el = ev.target.closest?.(".cb-card");
    clearTimeout(peekTimer);
    if (!el || ev.target.closest("button, .cb-pin, .cb-edge")) return peek(null);
    if (view.s < 0.7 && !overrides.get(el.dataset.id)?.dragging) peekTimer = setTimeout(() => peek(el), 600);
  });
  vp.addEventListener("pointerdown", () => { clearTimeout(peekTimer); peek(null); }, true);
  vp.addEventListener("dblclick", ev => {
    const el = ev.target.closest(".cb-card");
    const c = el && board.item(el.dataset.id);
    if (c) editCard(c);
  });
  vp.addEventListener("dragover", ev => ev.preventDefault());
  vp.addEventListener("drop", onDrop);
  vp.addEventListener("animationend", ev => ev.target.classList?.remove("is-slam", "is-placing", "is-driving", "is-pressing"));
  root.querySelector(".cb-toolbar").addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.add === "note") addNote();
    else if (b.dataset.add === "image") addPicture();
    else if (b.dataset.add === "import") importNotes();
    else if (b.dataset.view === "fit") fitView();
    else if (b.hasAttribute("data-lock-menu")) lockMenu(b);
    else if (b.hasAttribute("data-trash")) trashMenu(b);
    else for (const p of parts) p.onToolbar?.(b, board);
  });
  if ("ResizeObserver" in window) {
    let first = true;
    new ResizeObserver(() => { if (first) { first = false; return; } fitView(); }).observe(vp);
  }
  requestAnimationFrame(() => { fitView(); render(); });
  live({ op: "here" }, true);
}

/* ───────── 저장 구조 옮기기 (GM 한 명이 한 번) ─────────
 * 0.27: 한 칸에 몰려 있던 보드를 종류별 칸으로 나누고, 숨긴 카드의 내용을 비밀 문서로 옮긴다. */
async function migrateBoard() {
  if (!game.user.isGM || (game.users.activeGM && game.users.activeGM.id !== game.user.id)) return;
  try {
    const moved = await migrateStore(STORE);
    const sec = secrets();
    const leak = getItems(STORE).filter(i => i.kind === "card" && i.hidden && !sec[i.id] && SECRET_KEYS.some(k => i[k] != null));
    if (leak.length) {
      const patch = {};
      const ops = leak.map(i => ({ op: "upsert", item: splitSecret({ id: i.id, hidden: true }, patch) }));
      await writeSecrets(patch);
      await batchItems(STORE, ops);
    }
    if (moved || leak.length) console.log(`crafter-core | 수사 보드 저장 정리: 항목 ${moved}개를 종류별 칸으로, 숨긴 카드 ${leak.length}장의 내용을 비밀 문서로 옮겼어요.`);
  } catch (err) { console.error("crafter-core | 수사 보드 저장 정리 실패", err); }
}

/* ───────── 도크 버튼 ───────── */

function mountButton() {
  if (!game.ready || document.getElementById("crafter-board-btn")) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-board-btn" class="crafter-dock-btn" data-tooltip="함께 쓰는 수사 보드 (Alt+B)">
    <i class="fa-solid fa-thumbtack"></i><span>수사 보드</span></button>`;
  const row = dockSlot("row");
  const after = ["#crafter-tools-btn", "#crafter-stage-btn", "#crafter-records-btn", "#crafter-cards-btn"]
    .map(sel => row.querySelector(sel)?.closest(".crafter-dock__item")).find(Boolean);
  if (after) after.after(item); else row.append(item);
  item.querySelector("button").addEventListener("click", openBoard);
}

/* ───────── 기능 정의 ───────── */

export const boardFeature = {
  setup() {
    game.settings.register(MODULE_ID, LAST_STRING, { scope: "client", config: false, type: String, default: STRING_COLORS[0] });
    registerStore(STORE, {
      // 종류별로 나눠 저장: 카드 · 실 · 그림(선·도장) · 나머지(설정·가구·소품)
      shards: { cards: i => i.kind === "card", links: i => i.kind === "link", ink: i => i.kind === "stroke" || i.kind === "stamp" },
      canWrite: (user, op, item, prev, all) => lockAllows(user, op, item, prev, LOCKS[all?.["board-config"]?.lock] ? all["board-config"].lock : "open"),
      trash: item => item?.kind === "card" || item?.kind === "link"
    });
    Hooks.on(storeHook(STORE), () => { cache = null; if (root) scheduleRender(); });
    for (const h of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"])
      Hooks.on(h, doc => { if (game.user.isGM && doc.getFlag?.(MODULE_ID, "boardSecrets")) { cache = null; if (root) scheduleRender(); } });
    Hooks.once("ready", () => setTimeout(migrateBoard, 1500));
    onSocket("boardLive", onLive);
    setInterval(() => { if (root) live({ op: "here" }, true); }, 30000);
    setInterval(() => { if (root && remoteDraw.size) scheduleRender(); }, 4000);
    Hooks.on("userConnected", (user, on) => { if (!on) { remoteDraw.delete(user.id); viewers.delete(user.id); if (root) scheduleRender(); } });
  },
  enable() { whenReady(() => { mountButton(); setTimeout(mountButton, 1200); }); },
  update() { artHooks.forEach(fn => fn()); },
  disable() {
    whenReady(() => {
      byId(WIN_ID)?.querySelector(".crafter-window__close")?.click();
      document.getElementById("crafter-board-btn")?.closest(".crafter-dock__item")?.remove();
      cleanupDock();
    });
  }
};
