import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board, TYPE_LABEL, CORK, PAPER_COLORS } from "./board.mjs";
import { formOf } from "./board-forms.mjs";

/**
 * 수사 보드의 가구: 정면에서 본 책상(서류 더미 받침), 서류 캐비닛(이름표 붙은 서랍 3칸).
 *
 *  - 카드를 끌어 서랍이나 서류 더미에 놓으면 쏙 들어간다(board.mjs의 stowAnim). 카드의 in 값이 그 보관함 id가 된다.
 *  - 서랍을 누르면 위에서 내려다본 서랍이 위에서 아래로 열리고, 안의 파일철들이 보인다.
 *    마우스를 따라 파일철이 살짝 들리고, 누르면 꺼내지며 펼쳐진다.
 *  - 서류 더미는 같은 방식이지만 서랍 여는 연출 없이 책상 위를 내려다본다. 넣은 양만큼 정면 모습의 더미가 높아진다.
 *  - 파일철 종류: 투명 폴대 파일, 노란 클래식 파일철, 마분지 종이 파일, 얇은 종이 묶음(메모 기본). 색도 바꾼다.
 */

export const DESK = { x: 250, y: 1130, w: 1440 };
export const PILE = { x: 1150, w: 400 };
/** 서류함: 보드판 오른쪽에 세운 키 큰 캐비닛. 서랍 칸 수는 보드 설정(board-config)의 drawers */
export const CAB = { x: 1930, y: 40, w: 420, h: 1400 };
const DRAWER_GAP = 10;
/** 캐비닛 그림이 있으면 그림 속 빈 칸(위 테두리 아래 ~ 받침대 위)에 서랍을 맞춘다 */
const artCab = () => !!board.root?.classList.contains("has-art-cabinet");
const cabTop = () => artCab() ? 80 : 34;
const cabUse = () => artCab() ? 1190 : 1150;
const DEFAULT_LABELS = ["인물", "사건", "증거", "장소", "세력", "물건", "기타", "보관"];
export const MIN_DRAWERS = 1, MAX_DRAWERS = 8;
export const drawerCount = () => Math.min(MAX_DRAWERS, Math.max(MIN_DRAWERS, Number(board.item("board-config")?.drawers) || 4));
const drawers = () => Array.from({ length: drawerCount() }, (_, i) => ({ id: `cab-${i + 1}`, label: DEFAULT_LABELS[i] ?? `서랍 ${i + 1}` }));
const drawerH = () => Math.min(300, Math.floor((cabUse() - DRAWER_GAP * (drawerCount() - 1)) / drawerCount()));
const drawerY = i => CAB.y + cabTop() + i * (drawerH() + DRAWER_GAP);

export const FOLDER_STYLES = {
  manila: { label: "클래식 파일철 (노란 마닐라)", colors: ["#E6C46E", "#D9A94E", "#E8D9A8", "#C9B27A"] },
  clear: { label: "투명 폴대 파일", colors: ["#3478D4", "#D63A3A", "#3BAA5C", "#2B2B2B", "#8E5BD0", "#F28C28"] },
  kraft: { label: "마분지 종이 파일", colors: ["#B48A5A", "#9C7148", "#C7A57A", "#7E6046"] },
  bundle: { label: "얇은 종이 묶음", colors: ["#F6F3EA", "#FFF3A3", "#FFD6E0", "#CFE6FF"] }
};
const defaultStyle = c => c.type === "note" ? "bundle" : c.type === "doc" ? "manila" : c.type === "handout" ? "clear" : "kraft";
export const folderOf = c => {
  const style = FOLDER_STYLES[c.folder?.style] ? c.folder.style : defaultStyle(c);
  return { style, color: c.folder?.color || FOLDER_STYLES[style].colors[0], tab: Number.isFinite(c.folder?.tab) ? c.folder.tab : null };
};

const containerName = id => id === "desk" ? "책상 위 서류 더미" : (board.item(`label-${id}`)?.text ?? drawers().find(d => d.id === id)?.label ?? DEFAULT_LABELS[Number(id.split("-")[1]) - 1] ?? "서랍");
const inside = id => board.cards().filter(c => c.in === id).sort((a, b) => (a.inAt ?? 0) - (b.inAt ?? 0));
const pileHeight = n => n ? Math.min(250, 10 + n * 9) : 0;

/* ───────── 정면 모습 ───────── */

function renderFurniture(stage) {
  const off = board.item("board-config")?.lampOff ? "off" : "on";
  if (board.root && board.root.dataset.lamp !== off) board.root.dataset.lamp = off;
  const box = stage.querySelector(".cb-furniture");
  if (!box.dataset.built) {
    box.dataset.built = "1";
    box.innerHTML = `
      <div class="cb-desk" style="left:${DESK.x}px;top:${DESK.y}px;width:${DESK.w}px">
        <div class="cb-desk__top"></div><div class="cb-desk__apron"><span></span><span></span></div>
        <div class="cb-desk__leg is-l"></div><div class="cb-desk__leg is-r"></div>
      </div>
      <div class="cb-pile" data-container="desk" tabindex="0" role="button" aria-label="책상 위 서류 더미 열기" style="left:${PILE.x}px;top:${DESK.y}px;width:${PILE.w}px">
        <div class="cb-pile__stack"></div>
        <div class="cb-pile__tray"></div>
        <div class="cb-pile__tag"></div>
      </div>
      <div class="cb-cabinet" style="left:${CAB.x}px;top:${CAB.y}px;width:${CAB.w}px;height:${CAB.h}px">
        <div class="cb-cabinet__cap"></div>
        <div class="cb-cabinet__drawers"></div>
        <div class="cb-cabinet__corner" aria-hidden="true"></div>
        <div class="cb-cabinet__tools">
          <button type="button" data-drawer-add title="서랍 칸 추가"><i class="fa-solid fa-arrow-up"></i><sup>+</sup></button>
          <button type="button" data-drawer-remove title="맨 아래 서랍 칸 빼기"><i class="fa-solid fa-arrow-down"></i><sup>−</sup></button>
        </div>
      </div>`;
    setupCorner(box.querySelector(".cb-cabinet"));
  }
  const holder = box.querySelector(".cb-cabinet__drawers");
  const list = drawers();
  const stampD = `${list.length}|${artCab()}`;
  if (holder.dataset.n !== stampD) {
    holder.dataset.n = stampD;
    const h = drawerH();
    holder.innerHTML = list.map((d, i) => `<div class="cb-drawer" data-container="${d.id}" tabindex="0" role="button" style="top:${drawerY(i) - CAB.y}px;height:${h}px;--dh:${h}px">
        <button type="button" class="cb-drawer__label" data-rename="${d.id}" title="이름표 바꾸기"><span></span><small class="cb-drawer__count"></small></button>
        <div class="cb-drawer__pull"></div>
      </div>`).join("");
  }
  for (const d of list) {
    const el = holder.querySelector(`.cb-drawer[data-container="${d.id}"]`);
    const n = inside(d.id).length;
    el.querySelector(".cb-drawer__label span").textContent = containerName(d.id);
    el.querySelector(".cb-drawer__label small").textContent = n ? `${n}` : "";
    el.title = `${containerName(d.id)} 서랍 · 파일 ${n}개 · 누르면 열기`;
    el.setAttribute("aria-label", `${containerName(d.id)} 서랍 열기, 파일 ${n}개`);
  }
  box.querySelector("[data-drawer-add]").disabled = list.length >= MAX_DRAWERS;
  box.querySelector("[data-drawer-remove]").disabled = list.length <= MIN_DRAWERS;
  const n = inside("desk").length;
  const pile = box.querySelector(".cb-pile");
  const h = pileHeight(n);
  const stack = pile.querySelector(".cb-pile__stack");
  stack.style.height = `${h}px`;
  stack.style.setProperty("--n", String(n));
  // 종이마다 살짝 어긋나게: 위쪽 몇 장만 따로 그린다
  const top = Math.min(n, 6);
  if (stack.childElementCount !== top) {
    stack.innerHTML = Array.from({ length: top }, (_, i) =>
      `<i style="bottom:${h - 6 - i * 7}px;--off:${((i * 37) % 13) - 6}px;--tilt:${((i * 53) % 7) - 3}deg"></i>`).join("");
  } else {
    [...stack.children].forEach((el, i) => { el.style.bottom = `${h - 6 - i * 7}px`; });
  }
  const tag = pile.querySelector(".cb-pile__tag");
  const tagText = n ? "서류 더미" : "서류 더미 (여기에 놓기)";
  if (tag.dataset.n !== String(n)) { tag.dataset.n = String(n); tag.innerHTML = `${tagText}<small class="cb-pile__count">${n || ""}</small>`; }
  pile.title = n ? `책상 위 서류 ${n}개 · 누르면 보기` : "카드를 끌어 여기에 놓으면 책상 위에 쌓여요";
}

/* ───────── 끌어 넣기 ───────── */

function dropTest(p, card) {
  if (card.kind !== "card") return null;
  if (p.x >= CAB.x && p.x <= CAB.x + CAB.w) {
    const list = drawers();
    for (let i = 0; i < list.length; i++) {
      const y = drawerY(i);
      if (p.y >= y && p.y <= y + drawerH()) return { key: list[i].id, container: list[i].id };
    }
  }
  const h = pileHeight(inside("desk").length);
  if (p.x >= PILE.x - 30 && p.x <= PILE.x + PILE.w + 30 && p.y >= DESK.y - h - 150 && p.y <= DESK.y + 30) return { key: "desk", container: "desk" };
  return null;
}

function highlight(target) {
  board.root?.querySelectorAll(".cb-furniture [data-container].is-hover").forEach(el => el.classList.remove("is-hover"));
  if (target) board.root?.querySelector(`.cb-furniture [data-container="${target.container}"]`)?.classList.add("is-hover");
}

async function drop(target, card) {
  board.save({ id: card.id, in: target.container, inAt: Date.now() });
}

/** 들어가는 연출이 향할 곳 (무대 좌표) */
function slotPoint(container) {
  if (container === "desk") return { x: PILE.x + PILE.w / 2, y: DESK.y - pileHeight(inside("desk").length) - 20 };
  const i = drawers().findIndex(d => d.id === container);
  return i < 0 ? null : { x: CAB.x + CAB.w / 2, y: drawerY(i) + 10 };
}

/** 들어갈 때 서랍이 살짝 열렸다 닫힌다 */
function pulse(container) {
  const el = board.root?.querySelector(`.cb-furniture [data-container="${container}"]`);
  if (!el) return;
  el.classList.remove("is-taking");
  void el.offsetWidth;
  el.classList.add("is-taking");
  setTimeout(() => el.classList.remove("is-taking"), 900);
}

/* ───────── 누르기: 서랍 열기·이름표 ───────── */

function pointerDown(ev) {
  const tool = ev.target.closest(".cb-cabinet__tools button");
  if (tool) {
    ev.preventDefault();
    if (!tool.disabled) (tool.hasAttribute("data-drawer-add") ? addDrawer : removeDrawer)();
    return true;
  }
  if (ev.target.closest(".cb-cabinet__corner, .cb-cabinet__tools")) return true;
  const label = ev.target.closest(".cb-drawer__label");
  const holder = ev.target.closest(".cb-furniture [data-container]");
  if (!holder) return false;
  ev.preventDefault();
  const sx = ev.clientX, sy = ev.clientY;
  const w = board.win();
  const up = e => {
    w.removeEventListener("pointerup", up);
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 6) return;
    if (label) rename(label.dataset.rename);
    else openContainer(holder.dataset.container);
  };
  w.addEventListener("pointerup", up);
  return true;
}

async function rename(id) {
  const v = await board.modal({ title: "서랍 이름표", icon: "fa-solid fa-tag", fields: [{ name: "text", label: "이름", value: containerName(id) }] });
  if (v && v.text.trim()) board.save({ id: `label-${id}`, kind: "label", text: v.text.trim().slice(0, 16) });
}

/* ───────── 서랍 칸 늘리기·줄이기 ───────── */

/** 오른쪽 위 귀퉁이에 1초 머무르면 칸 버튼이 나타난다 */
function setupCorner(cab) {
  const corner = cab.querySelector(".cb-cabinet__corner");
  const tools = cab.querySelector(".cb-cabinet__tools");
  let timer = null, hide = null;
  const show = () => { clearTimeout(hide); cab.classList.add("is-tools"); };
  corner.addEventListener("pointerenter", () => { clearTimeout(hide); clearTimeout(timer); timer = setTimeout(show, 1000); });
  corner.addEventListener("pointerleave", () => { clearTimeout(timer); hide = setTimeout(() => cab.classList.remove("is-tools"), 700); });
  tools.addEventListener("pointerenter", () => clearTimeout(hide));
  tools.addEventListener("pointerleave", () => { hide = setTimeout(() => cab.classList.remove("is-tools"), 700); });
}

const saveConfig = patch => board.saveConfig(patch);

function addDrawer() {
  const n = drawerCount();
  if (n < MAX_DRAWERS) saveConfig({ drawers: n + 1 });
}

async function removeDrawer() {
  const n = drawerCount();
  if (n <= MIN_DRAWERS) return;
  const id = `cab-${n}`;
  const files = inside(id);
  if (files.length) {
    const ok = await board.modal({ title: "서랍 칸 빼기", icon: "fa-solid fa-box-archive", submit: "빼기",
      extra: `<p class="cb-modal__hint">'${esc(containerName(id))}' 서랍에 파일이 ${files.length}개 있어요. 칸을 빼면 이 파일들은 책상 위 서류 더미로 옮겨져요.</p>` });
    if (!ok) return;
    await board.batch(files.map(c => ({ op: "upsert", item: { id: c.id, in: "desk", inAt: Date.now() } })));
  }
  saveConfig({ drawers: n - 1 });
}

/* ───────── 위에서 본 서랍·서류 더미 ───────── */

let openId = null;

const STYLE_ICON = { doc: "fa-solid fa-file-lines", image: "fa-solid fa-image", map: "fa-solid fa-map", handout: "fa-solid fa-book-open", note: "fa-solid fa-note-sticky" };

function folderStrip(c, i, n, isPile) {
  const f = folderOf(c);
  const title = esc(c.title || (c.type === "doc" ? formOf(c).label : TYPE_LABEL[c.type]));
  const tabAt = f.tab ?? 8 + ((i * 23) % 60);   // 탭 자리: 옮긴 자리가 있으면 그 자리, 없으면 파일마다 조금씩 엇갈리게
  const tilt = isPile ? (((i * 47) % 9) - 4) * 0.6 : (((i * 31) % 5) - 2) * 0.25;
  return `<button type="button" class="cb-file style-${f.style}" data-card="${c.id}" style="--fc:${esc(f.color)};--tab:${tabAt}%;--tilt:${tilt}deg;--i:${i};--dx:${(((i * 37) % 7) - 3) * 8}px">
    <span class="cb-file__in"><span class="cb-file__body"></span>
    <span class="cb-file__tab"><span class="cb-file__slip"><i class="${STYLE_ICON[c.type] ?? STYLE_ICON.note}"></i><b>${title}</b></span></span></span>
  </button>`;
}

/* 서랍·서류 더미 안에서 Shift로 여러 파일 고르기: Shift+누르기로 하나씩, Shift+빈 곳 끌기로 네모 안의 것을 한꺼번에.
 * 고른 파일 하나를 창 밖으로 끌어 놓으면 고른 것이 모두 보드로 나온다 */
const picked = new Set();
function paintPicked(files) {
  files.querySelectorAll(".cb-file").forEach(b => b.classList.toggle("is-picked", picked.has(b.dataset.card)));
  const n = picked.size;
  const hint = files.closest(".cb-tray")?.querySelector(".cb-tray__picked");
  if (hint) { hint.hidden = !n; hint.textContent = n ? `${n}개 골랐어요 · 하나를 창 밖으로 끌면 함께 나와요 · Esc로 풀기` : ""; }
}
function pickBand(files, ev, under = null) {
  const w = board.win(), doc = board.doc();
  let banding = false;
  const host = files.closest(".cb-tray");
  const hr = host.getBoundingClientRect();
  const x0 = ev.clientX, y0 = ev.clientY;
  const base = new Set(picked);
  const band = doc.createElement("div");
  band.className = "cb-trayband";
  host.append(band);
  const move = e => {
    if (!banding && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return;
    banding = true;
    const l = Math.min(x0, e.clientX), t = Math.min(y0, e.clientY), r = Math.max(x0, e.clientX), b = Math.max(y0, e.clientY);
    Object.assign(band.style, { left: `${l - hr.left}px`, top: `${t - hr.top}px`, width: `${r - l}px`, height: `${b - t}px` });
    picked.clear(); base.forEach(id => picked.add(id));
    files.querySelectorAll(".cb-file").forEach(f => {
      const q = (f.querySelector(".cb-file__tab") ?? f).getBoundingClientRect();
      const fr = f.getBoundingClientRect();
      // 서랍 파일은 겹쳐 서 있어 이름표(탭) 줄로, 서류 더미는 파일 전체로 본다
      const box = files.closest(".is-pile") ? fr : { left: fr.left, right: fr.right, top: q.top, bottom: q.bottom };
      if (box.left < r && box.right > l && box.top < b && box.bottom > t) picked.add(f.dataset.card);
    });
    paintPicked(files);
  };
  const up = () => {
    w.removeEventListener("pointermove", move); w.removeEventListener("pointerup", up); band.remove();
    if (banding || !under) return;
    const id = under.dataset.card;
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    paintPicked(files);
  };
  w.addEventListener("pointermove", move); w.addEventListener("pointerup", up);
}

function openContainer(id) {
  const root = board.root;
  if (!root) return;
  root.querySelector(".cb-overlay")?.remove();
  openId = id;
  picked.clear();
  const isPile = id === "desk";
  const el = board.doc().createElement("div");
  el.className = `cb-overlay ${isPile ? "is-pile" : "is-drawer"}`;
  el.innerHTML = `<div class="cb-tray">
      <header class="cb-tray__head">
        <i class="fa-solid ${isPile ? "fa-layer-group" : "fa-box-archive"}"></i>
        <h3></h3><small></small>
        ${isPile ? "" : `<button type="button" data-rename title="이름표 바꾸기"><i class="fa-solid fa-tag"></i></button>`}
        <button type="button" data-close title="닫기"><i class="fa-solid fa-xmark"></i></button>
      </header>
      <div class="cb-tray__box">${isPile ? "" : `<div class="cb-cabtop" aria-hidden="true"></div>`}<div class="cb-tray__inner"><div class="cb-tray__files"></div></div>${isPile ? "" : `<div class="cb-lipface" aria-hidden="true"></div><div class="cb-lip" aria-hidden="true"><i></i></div>`}</div>
      <p class="cb-tray__hint">${isPile
        ? "책상에 눕혀 쌓은 서류철이에요. 누르면 펼치고, 창 안에서 끌면 순서를 바꾸고, 창 밖으로 끌어 놓으면 보드에 꺼내 붙여요. Shift+누르기·Shift+끌기로 여러 개 골라 한꺼번에 꺼내요."
        : "휠을 굴리거나 바탕을 위아래로 끌면 서랍이 열리고 닫혀요(창 밖에서도 돼요). 파일을 누르면 펼치고, 창 안에서 끌면 순서를 바꾸고, 창 밖으로 끌어 놓으면 보드에 꺼내 붙여요. Shift+누르기·Shift+끌기로 여러 개 골라 한꺼번에 꺼내요. 이름표를 꾹 누르면 자리를 옮겨요. Esc로 닫아요."}</p>
      <p class="cb-tray__picked" role="status" hidden></p>
    </div>`;
  root.append(el);
  fillContainer();
  requestAnimationFrame(() => el.classList.add("is-open"));
  el.addEventListener("pointerdown", ev => { if (ev.target === el && isPile) closeContainer(); });
  el.querySelector("[data-close]").addEventListener("click", closeContainer);
  el.querySelector("[data-rename]")?.addEventListener("click", () => rename(id));
  const files = el.querySelector(".cb-tray__files");
  files.addEventListener("pointermove", ev => wave(files, ev));
  files.addEventListener("pointerleave", () => wave(files, null));
  files.addEventListener("pointerdown", ev => {
    if (ev.shiftKey && ev.button === 0) {
      // Shift: 서랍 여닫기·순서 바꾸기 대신 고르기. 놓으면 마우스 쪽 파일(들린 파일) 하나를, 끌면 네모로 여러 개를
      ev.stopPropagation(); ev.preventDefault();
      const b = ev.target.closest(".cb-file") ?? files.querySelector(".cb-file.is-hot");
      if (b) b.dataset.moved = "1";   // 이어지는 click이 파일을 펼치지 않게
      return pickBand(files, ev, b);
    }
    holdTab(files, ev); dragOut(el, ev);
  });
  files.addEventListener("click", ev => {
    const b = ev.target.closest(".cb-file");
    if (!b) return;
    if (b.dataset.moved) { delete b.dataset.moved; return; }
    if (picked.size) { picked.clear(); paintPicked(files); }
    pullOut(b);
  });
  // Esc: 펼친 파일철이 있으면 그것부터, 없으면 서랍을 닫는다 (초점이 어디 있든)
  const doc = board.doc();
  const onShift = ev => { if (el.isConnected) el.classList.toggle("is-shift", ev.shiftKey); };
  doc.addEventListener("keyup", onShift, true);
  const onKey = ev => {
    onShift(ev);
    if (ev.key !== "Escape" || !el.isConnected) return;
    if (ev.target.closest?.(".cb-modal")) return;
    ev.stopPropagation(); ev.preventDefault();
    const folder = el.querySelector(".cb-open.is-shown");
    if (folder) closeFolder(folder);
    else if (picked.size) { picked.clear(); paintPicked(files); }
    else closeContainer();
  };
  // Foundry 단축키(Esc로 메뉴 열기 등)보다 먼저 받도록 창(window) 단계에서 잡는다
  const kw = board.win();
  kw.addEventListener("keydown", onKey, true);
  el._unbind = () => { kw.removeEventListener("keydown", onKey, true); doc.removeEventListener("keyup", onShift, true); };
  if (!isPile) setupPull(el);
}

/* ───────── 서랍 끌어내기: 캐비닛 윗면(자리·크기 고정) 아래에서 서랍만 앞(화면 아래)으로 빠져나온다 ─────────
 * 서랍이 움직이면 안의 서류철이 관성으로 쏠렸다가 용수철처럼 출렁이며 제자리로 돌아온다.
 * 당길 때는 뒤(화면 위)로, 밀어 넣을 때는 앞으로 쏠리고, 뒤쪽 철일수록 더 많이 밀려 간격이 줄었다 늘었다 한다. */
function setupPull(el) {
  const box = el.querySelector(".cb-tray__box");
  const w = board.win();
  const calm = w.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("crafter-reduce-motion");
  let pull = 0, x = 0, v = 0, raf = 0, last = 0;
  const len = () => el.querySelector(".cb-tray__inner").offsetHeight;
  const lipH = () => el.querySelector(".cb-lip").offsetHeight;
  const slosh = () => {
    const files = [...box.querySelectorAll(".cb-file:not(.is-pulled)")];
    const n = Math.max(1, files.length - 1);
    files.forEach((f, i) => {
      const d = Math.pow(i / n, 0.8);                 // 0 = 맨 앞, 1 = 맨 뒤
      f.style.setProperty("--slosh", `${(x * (0.25 + d)).toFixed(1)}px`);
      f.style.setProperty("--slant", `${(Math.max(-1, Math.min(1, x / 30)) * 22 * (0.4 + d)).toFixed(1)}deg`);
    });
  };
  const tick = t => {
    const dt = Math.min(0.033, (t - (last || t)) / 1000 || 0.016); last = t;
    v += (-170 * x - 11 * v) * dt; x += v * dt;
    slosh();
    if (Math.abs(x) < 0.15 && Math.abs(v) < 0.5) { x = v = 0; slosh(); raf = 0; last = 0; box.classList.remove("is-sloshing"); return; }
    raf = w.requestAnimationFrame(tick);
  };
  const kick = dp => {
    if (calm || !dp) return;
    v += -dp * 14; x = Math.max(-42, Math.min(42, x - dp * 0.25));
    box.classList.add("is-sloshing");
    if (!raf) raf = w.requestAnimationFrame(tick);
  };
  const apply = (val, smooth) => {
    const L = len();
    const prev = pull;
    pull = Math.max(0, Math.min(L, val));
    box.classList.toggle("is-smooth", !!smooth);
    box.style.setProperty("--pull", `${pull}px`);
    box.classList.toggle("is-shut", pull < 2);
    if (!smooth) kick(pull - prev);
  };
  el._pull = apply;
  // 휠: 커서가 서랍 창 밖(어두운 바탕)에 있어도 서랍이 열리고 닫힌다. 펼친 파일철이 떠 있으면 건드리지 않는다
  el.addEventListener("wheel", ev => {
    if (el.querySelector(".cb-open") || ev.target.closest?.(".cb-modal")) return;
    ev.preventDefault();
    apply(pull + ev.deltaY * 0.8);
  }, { passive: false });
  // 바탕을 잡고 끌어도 서랍을 여닫는다. 거의 안 움직이고 놓으면 지금처럼 창을 닫는다
  el.addEventListener("pointerdown", ev => {
    if (ev.target !== el || ev.button !== 0) return;
    ev.stopImmediatePropagation();
    const y0 = ev.clientY, x0 = ev.clientX, p0 = pull;
    let moved = false;
    const move = e => { if (!moved && Math.hypot(e.clientX - x0, e.clientY - y0) < 6) return; moved = true; apply(p0 + (e.clientY - y0) * 1.3); };
    const up = () => { w.removeEventListener("pointermove", move); w.removeEventListener("pointerup", up); if (!moved) closeContainer(); };
    w.addEventListener("pointermove", move); w.addEventListener("pointerup", up);
  });
  // 손잡이(앞판)나 서랍 안 빈 곳을 잡고 아래로 끌면 열리고, 위로 올리면 닫힌다
  box.addEventListener("pointerdown", ev => {
    if (ev.button !== 0 || ev.target.closest(".cb-file")) return;
    ev.preventDefault();
    const y0 = ev.clientY, p0 = pull;
    const move = e => apply(p0 + (e.clientY - y0) * 1.3);
    const up = () => { w.removeEventListener("pointermove", move); w.removeEventListener("pointerup", up); };
    w.addEventListener("pointermove", move); w.addEventListener("pointerup", up);
  });
  apply(0);
  // 열면 10%쯤만 빠져 있다
  // 처음엔 살짝(10%)만 열어 둔다. 빈 서랍은 안내가 보이게 절반쯤 연다
  const empty = !el.querySelector(".cb-file");
  setTimeout(() => apply(Math.min(len(), (box.clientHeight - el.querySelector(".cb-cabtop").offsetHeight - lipH()) * (empty ? 0.45 : 0.1)), true), 120);
}

function fillContainer() {
  const el = board.root?.querySelector(".cb-overlay");
  if (!el || !openId) return;
  const list = inside(openId);
  const isPile = openId === "desk";
  el.querySelector(".cb-tray__head h3").textContent = containerName(openId);
  el.querySelector(".cb-tray__head small").textContent = list.length ? `파일 ${list.length}개` : "비어 있어요";
  const files = el.querySelector(".cb-tray__files");
  const stamp = list.map(c => c.id + JSON.stringify(c.folder ?? {}) + (c.title ?? "")).join("|");
  if (files.dataset.stamp === stamp) return;
  files.dataset.stamp = stamp;
  files.innerHTML = list.length
    ? list.map((c, i) => folderStrip(c, i, list.length, isPile)).join("")
    : `<div class="cb-tray__empty">${isPile ? "카드를 책상 위 서류 더미로 끌어 놓으면 여기에 쌓여요." : "카드를 이 서랍으로 끌어 놓으면 파일철로 보관돼요."}</div>`;
  for (const id of [...picked]) if (!list.some(k => k.id === id)) picked.delete(id);
  paintPicked(files);
  if (el._pull) requestAnimationFrame(() => el._pull(parseFloat(el.querySelector(".cb-tray__box").style.getPropertyValue("--pull")) || 0));
}

/** 이름표를 꾹 누르고 있으면(0.45초) 잡혀서 좌우로 옮길 수 있다. 놓으면 그 자리에 저장. */
function holdTab(files, ev) {
  if (ev.button !== 0 || files.closest(".is-sloshing")) return;
  const btn = ev.target.closest(".cb-file");
  const tr = btn?.querySelector(".cb-file__tab")?.getBoundingClientRect();
  // 그림 층은 눌리지 않으므로(pointer-events: none) 이름표 자리는 좌표로 확인한다
  if (!tr || ev.clientX < tr.left - 4 || ev.clientX > tr.right + 4 || ev.clientY < tr.top - 6 || ev.clientY > tr.bottom + 14) return;
  const w = board.win();
  const x0 = ev.clientX, y0 = ev.clientY;
  let grabbed = false, pct = null;
  const timer = setTimeout(() => {
    grabbed = true;
    btn.classList.add("is-tabgrab");
    files.classList.add("is-tabmoving");
  }, 450);
  const move = e => {
    if (!grabbed) { if (Math.hypot(e.clientX - x0, e.clientY - y0) > 6) cancel(); return; }
    const r = btn.getBoundingClientRect();
    const tab = btn.querySelector(".cb-file__tab");
    const tw = tab.getBoundingClientRect().width;
    pct = Math.round(Math.min(100 - tw / r.width * 100 - 1, Math.max(1, (e.clientX - r.left - tw / 2) / r.width * 100)));
    btn.style.setProperty("--tab", `${pct}%`);
  };
  const up = () => {
    clearTimeout(timer);
    stop();
    if (!grabbed) return;
    btn.classList.remove("is-tabgrab");
    files.classList.remove("is-tabmoving");
    btn.dataset.moved = "1";
    setTimeout(() => delete btn.dataset.moved, 300);
    const c = board.item(btn.dataset.card);
    if (c && pct != null) board.save({ id: c.id, folder: { ...(c.folder ?? {}), tab: pct } });
  };
  const cancel = () => { clearTimeout(timer); stop(); };
  const stop = () => { w.removeEventListener("pointermove", move); w.removeEventListener("pointerup", up); };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", up);
}

/**
 * 파일을 끌어서 서랍·서류 더미 창 밖(보드 위)에 놓으면 그 자리에 꺼내 붙인다.
 * 창 안에서 놓으면 취소. 살짝 움직이는 건 누르기(펼치기)로 본다.
 */
function dragOut(overlay, ev) {
  if (ev.button !== 0) return;
  const btn = ev.target.closest(".cb-file");
  const c = btn && board.item(btn.dataset.card);
  if (!c) return;
  const w = board.win(), doc = board.doc();
  const x0 = ev.clientX, y0 = ev.clientY;
  const tray = overlay.querySelector(".cb-tray");
  // 고른 파일을 잡았으면 고른 것 모두, 아니면 이 파일 하나
  const group = picked.has(c.id) && picked.size > 1 ? [c, ...[...picked].filter(id => id !== c.id).map(id => board.item(id)).filter(Boolean)] : [c];
  let ghost = null;
  const outside = e => { const r = tray.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  const move = e => {
    if (!ghost) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < 10 || btn.classList.contains("is-tabgrab")) return;
      ghost = doc.createElement("div");
      ghost.className = "cb-dragout";
      const wd = c.w || 220;
      ghost.innerHTML = `<div class="cb-card type-${c.type}" style="width:${wd}px;--rot:-3deg">${board.cardHTML(c)}</div>`
        + (group.length > 1 ? `<span class="cb-dragout__count">${group.length}</span>` : "");
      board.root.append(ghost);
      group.forEach(k => overlay.querySelector(`.cb-file[data-card="${k.id}"]`)?.classList.add("is-dragging-out"));
    }
    const hr = board.root.getBoundingClientRect();
    ghost.style.transform = `translate(${e.clientX - hr.left - 40}px, ${e.clientY - hr.top - 24}px) scale(0.55)`;
    ghost.classList.toggle("is-out", outside(e));
    overlay.classList.toggle("is-dragout", outside(e));
    markSlot(overlay, outside(e) ? null : e, btn);
  };
  const up = e => {
    w.removeEventListener("pointermove", move);
    w.removeEventListener("pointerup", up);
    w.removeEventListener("pointercancel", up);
    if (!ghost) return;
    btn.dataset.moved = "1";
    setTimeout(() => delete btn.dataset.moved, 300);
    ghost.remove();
    markSlot(overlay, null);
    overlay.querySelectorAll(".cb-file.is-dragging-out").forEach(b => b.classList.remove("is-dragging-out"));
    overlay.classList.remove("is-dragout");
    if (e.type === "pointercancel") return;
    if (!outside(e)) return group.length > 1 ? undefined : reorder(overlay, c, e);
    const p = board.toStage(e.clientX - 40, e.clientY - 20);
    const now = Date.now();
    // 여러 장은 놓은 자리에서 조금씩 비껴 겹쳐 놓는다
    board.batch(group.map((k, i) => ({ op: "upsert", item: { id: k.id, in: null, outAt: now + i, x: Math.round(p.x + i * 28), y: Math.round(p.y + i * 22) } })));
    group.forEach(k => picked.delete(k.id));
    const out = new Set(group.map(k => k.id));
    if (!inside(openId).filter(k => !out.has(k.id)).length) closeContainer();
  };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", up);
  w.addEventListener("pointercancel", up);
}

/* ───────── 창 안에서 끌어 놓으면 파일철 순서 바꾸기 ───────── */

/** 화면에서 위→아래 순서로 본 파일철과, 커서가 들어갈 자리(그 앞 칸 번호) */
function slotAt(overlay, e, btn) {
  const files = [...overlay.querySelectorAll(".cb-tray__files .cb-file")].filter(b => b !== btn)
    .map(b => ({ b, r: b.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
  let at = files.findIndex(f => e.clientY < f.r.top + f.r.height / 2);
  if (at < 0) at = files.length;
  return { files, at };
}
function markSlot(overlay, e, btn) {
  overlay.querySelectorAll(".cb-file.is-slot-before, .cb-file.is-slot-after").forEach(b => b.classList.remove("is-slot-before", "is-slot-after"));
  if (!e) return;
  const { files, at } = slotAt(overlay, e, btn);
  if (files[at]) files[at].b.classList.add("is-slot-before");
  else files.at(-1)?.b.classList.add("is-slot-after");
}
function reorder(overlay, c, e) {
  const btn = overlay.querySelector(`.cb-file[data-card="${c.id}"]`);
  const { files, at } = slotAt(overlay, e, btn);
  const seen = files.map(f => f.b.dataset.card);
  seen.splice(at, 0, c.id);
  // 서랍은 아래(앞)부터 쌓여 보이므로 저장 순서는 화면 순서의 반대
  const order = openId === "desk" ? seen : seen.reverse();
  const list = inside(openId);
  if (order.every((id, i) => list[i]?.id === id)) return;
  const base = Math.min(...list.map(k => k.inAt ?? 0)) || Date.now() - order.length;
  board.batch(order.map((id, i) => ({ op: "upsert", item: { id, inAt: base + i } })));
}

/** 마우스 쪽 파일이 들리고 주변 파일이 조금씩 비켜 선다 */
function wave(files, ev) {
  const items = [...files.querySelectorAll(".cb-file:not(.is-pulled)")];
  if (!ev) { items.forEach(b => { b.style.removeProperty("--lift"); b.style.removeProperty("--push"); b.classList.remove("is-hot"); }); return; }
  if (files.closest(".is-pile")) {
    let hot = -1;
    items.forEach((b, i) => { const r = b.getBoundingClientRect(); if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) hot = i; });
    items.forEach((b, i) => { b.style.setProperty("--lift", i === hot ? "1" : "0"); b.classList.toggle("is-hot", i === hot); });
    return;
  }
  const rects = items.map(b => b.getBoundingClientRect());
  let hot = -1, best = Infinity;
  rects.forEach((r, i) => { const d = Math.abs(ev.clientY - (r.top + r.height / 2)); if (d < best) { best = d; hot = i; } });
  const bx = files.getBoundingClientRect();
  const calm = files.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("crafter-reduce-motion");
  const sway = calm ? 0 : ((ev.clientX - bx.left) / bx.width - 0.5) * 6;
  items.forEach((b, i) => {
    const d = i - hot;
    const near = Math.max(0, 1 - Math.abs(d) / 3);
    b.style.setProperty("--lift", `${(d === 0 ? 1 : near * 0.35).toFixed(2)}`);
    b.style.setProperty("--push", `${(d === 0 ? 0 : Math.sign(d) * near * 5).toFixed(1)}px`);
    b.style.setProperty("--sway", `${(sway * near).toFixed(1)}px`);
    b.classList.toggle("is-hot", d === 0);
  });
}

function closeContainer() {
  const el = board.root?.querySelector(".cb-overlay");
  openId = null;
  picked.clear();
  if (!el) return;
  el._unbind?.();
  el.classList.remove("is-open");
  el.classList.add("is-closing");
  setTimeout(() => el.remove(), 380);
}

/** 파일을 꺼내면 위로 빠지며 흐려지고, 거의 끝날 즈음 펼친 파일철이 나타난다 */
function pullOut(btn) {
  const c = board.item(btn.dataset.card);
  if (!c) return;
  btn.classList.add("is-pulled");
  setTimeout(() => showFolder(c), 260);
}

/* 펼친 파일철: 양쪽 면을 한 장의 책상처럼 쓴다. 본문 카드와 덧붙인 종이를 끌어 옮기고, 모서리로 크기를 바꾸고, 두 번 눌러 고친다 */
const SHEET_DESK = { w: 900, h: 580 };
const SHEET_W = [140, 480];
const sheetsOf = c => Array.isArray(c.sheets) ? c.sheets : [];
const mainAt = c => ({ x: c.folder?.mx ?? SHEET_DESK.w / 2 + Math.max(10, (SHEET_DESK.w / 2 - Math.min(c.w || 260, 400)) / 2), y: c.folder?.my ?? 30 });

function showFolder(c) {
  const overlay = board.root?.querySelector(".cb-overlay");
  if (!overlay) return;
  overlay.querySelector(".cb-open")?.remove();
  const f = folderOf(c);
  const el = board.doc().createElement("div");
  el.className = `cb-open style-${f.style}`;
  el.dataset.card = c.id;
  el.style.setProperty("--fc", f.color);
  const can = board.mayEdit(c);
  el.innerHTML = `<div class="cb-open__folder">
      <div class="cb-open__cover"><span class="cb-open__tabtext">${esc(c.title || TYPE_LABEL[c.type])}</span></div>
      <div class="cb-open__page"></div>
      <div class="cb-open__desk"><div class="cb-open__canvas" style="width:${SHEET_DESK.w}px;height:${SHEET_DESK.h}px"></div></div>
    </div>
    <p class="cb-open__hint">${can ? "끌어서 옮기고, 왼쪽·오른쪽·아래 가장자리를 끌어 크기를 바꿔요. 두 번 누르면 고치고, ✕로 버려요." : "보기만 할 수 있어요."}</p>
    <div class="cb-open__actions">
      <button type="button" data-out class="is-primary"><i class="fa-solid fa-thumbtack"></i> 보드에 꺼내 붙이기</button>
      ${can ? `<button type="button" data-sheet><i class="fa-solid fa-file-circle-plus"></i> 종이 추가</button>
      <button type="button" data-style><i class="fa-solid fa-folder"></i> 파일철 바꾸기</button>` : ""}
      ${board.canDelete(c) ? `<button type="button" data-del class="is-danger" title="파일 버리기" aria-label="파일 버리기"><i class="fa-solid fa-trash"></i></button>` : ""}
      <button type="button" data-back><i class="fa-solid fa-rotate-left"></i> 다시 넣기</button>
    </div>`;
  overlay.append(el);
  const desk = el.querySelector(".cb-open__desk");
  const canvas = el.querySelector(".cb-open__canvas");
  const fit = () => { const k = Math.min(desk.clientWidth / SHEET_DESK.w, desk.clientHeight / SHEET_DESK.h) || 1; canvas.style.transform = `scale(${k.toFixed(4)})`; canvas.dataset.k = k; };
  el._paint = () => paintDesk(el, can);
  requestAnimationFrame(() => { fit(); el._paint(); el.classList.add("is-shown"); });
  const ro = new (board.win().ResizeObserver)(fit);
  ro.observe(desk);
  el._unobserve = () => ro.disconnect();
  if (can) bindDesk(el);
  // 서류 바깥 빈 곳을 누르면 닫는다(다시 서랍으로)
  el.addEventListener("pointerdown", ev => { if (ev.button === 0 && (ev.target === el || ev.target.classList.contains("cb-open__hint"))) { ev.stopPropagation(); closeFolder(el); } });
  el.querySelector("[data-back]").addEventListener("click", () => closeFolder(el));
  el.querySelector("[data-out]").addEventListener("click", () => {
    closeFolder(el, true);
    const n = board.cards().filter(k => !k.in).length;
    const was = c.in;
    Promise.resolve(board.save({ id: c.id, in: null, outAt: Date.now(), x: CORK.x + 200 + (n % 8) * 60, y: CORK.y + CORK.h - 330 - (n % 3) * 30 }))
      .then(() => { if (openId === was && !inside(was).length) setTimeout(closeContainer, 350); });
  });
  el.querySelector("[data-sheet]")?.addEventListener("click", () => addSheet(c.id));
  el.querySelector("[data-style]")?.addEventListener("click", ev => styleMenu(c, ev));
  el.querySelector("[data-del]")?.addEventListener("click", async () => {
    const ok = await board.modal({ title: "파일 버리기", icon: "fa-solid fa-trash", submit: "버리기",
      extra: `<p class="cb-modal__hint">'${esc(c.title || TYPE_LABEL[c.type])}'을(를) 버릴까요? 덧붙인 종이도 함께 버려져요. Ctrl+Z로 되돌릴 수 있어요.</p>` });
    if (!ok) return;
    closeFolder(el, true);
    board.remove(c.id);
  });
}

/** 데이터가 바뀌었으면 책상 위를 다시 그린다 (끌고 있는 동안은 건드리지 않는다) */
function paintDesk(el, can) {
  const c = board.item(el.dataset.card);
  const canvas = el.querySelector(".cb-open__canvas");
  if (!c || !canvas || el._drag) return;
  const stamp = JSON.stringify([c.type, c.title, c.body, c.color, c.img, c.fields, c.form, c.w, c.h, c.back, c.flipped, c.folder?.mx, c.folder?.my, c.sheets]);
  if (canvas.dataset.stamp === stamp) return;
  canvas.dataset.stamp = stamp;
  const m = mainAt(c);
  const isNote = sheet => sheet || c.type === "note";
  const tools = sheet => can ? `<span class="cb-sheetitem__tools">
      <button type="button" data-edit title="고치기" aria-label="고치기"><i class="fa-solid fa-pen"></i></button>
      ${sheet || board.canDelete(c) ? `<button type="button" data-drop title="${sheet ? "이 종이 버리기" : "이 메모 버리기"}" aria-label="${sheet ? "이 종이 버리기" : "이 메모 버리기"}"><i class="fa-solid fa-xmark"></i></button>` : ""}
    </span><span class="cb-sheetitem__edge is-l" data-edge="l"></span><span class="cb-sheetitem__edge is-r" data-edge="r"></span>${isNote(sheet)
      ? `<span class="cb-sheetitem__edge is-b" data-edge="b"></span><span class="cb-sheetitem__edge is-bl" data-edge="lb"></span><span class="cb-sheetitem__edge is-br" data-edge="rb"></span>` : ""}` : "";
  canvas.innerHTML = sheetsOf(c).map((s, i) => `<div class="cb-sheetitem" data-sheet="${esc(s.id)}" tabindex="0" role="button" aria-label="덧붙인 종이: ${esc(s.title || "")}"
      style="left:${s.x}px;top:${s.y}px;width:${s.w}px;z-index:${i + 1};--rot:${s.rot ?? 0}deg">${board.noteHTML({ ...s, color: s.color || "#F4EBDD" }, s.w)}${tools(true)}</div>`).join("")
    + `<div class="cb-sheetitem is-main type-${c.type} ${c.flipped ? "is-flipped" : ""}" data-main tabindex="0" role="button" aria-label="본문: ${esc(c.title || TYPE_LABEL[c.type])}"
      style="left:${m.x}px;top:${m.y}px;width:${cardW(c)}px;z-index:${sheetsOf(c).length + 2}">${board.cardHTML(c)}${tools(false)}</div>`;
  board.fitNotes(canvas);
}
const cardW = c => c.w || ({ note: 220, doc: 300, image: 260, map: 420, handout: 220 })[c.type] || 220;


function bindDesk(el) {
  const canvas = el.querySelector(".cb-open__canvas");
  const card = () => board.item(el.dataset.card);
  canvas.addEventListener("dblclick", ev => {
    const it = ev.target.closest(".cb-sheetitem");
    if (it) editItem(card(), it);
  });
  canvas.addEventListener("keydown", ev => {
    const it = ev.target.closest?.(".cb-sheetitem");
    if (it && ev.target === it && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); editItem(card(), it); }
  });
  canvas.addEventListener("click", ev => {
    const it = ev.target.closest(".cb-sheetitem");
    if (!it) return;
    if (ev.target.closest("[data-note-page]")) { turnNote(ev.target.closest("[data-note-page]")); return; }
    if (ev.target.closest("[data-edit]")) editItem(card(), it);
    else if (ev.target.closest("[data-drop]")) {
      const c = card();
      if (it.dataset.main != null) dropMain(el, c);
      else board.save({ id: c.id, sheets: sheetsOf(c).filter(s => s.id !== it.dataset.sheet) });
    }
  });
  canvas.addEventListener("pointerdown", ev => {
    const it = ev.target.closest(".cb-sheetitem");
    if (!it || ev.button !== 0 || ev.target.closest("button")) return;
    ev.preventDefault();
    const edge = ev.target.closest("[data-edge]")?.dataset.edge ?? "";
    const grip = !!edge;
    const pad = it.querySelector(":scope > .cb-notepad"), note = pad?.querySelector(".cb-note");
    const h0 = note?.offsetHeight ?? 0;
    let h = null;
    const k = Number(canvas.dataset.k) || 1;
    const sx = ev.clientX, sy = ev.clientY;
    const x0 = parseFloat(it.style.left), y0 = parseFloat(it.style.top), w0 = parseFloat(it.style.width);
    let moved = false;
    el._drag = true;
    it.classList.add("is-dragging");
    // 집어 든 종이는 맨 위로
    const z0 = it.style.zIndex;
    it.style.zIndex = "999";
    const move = e => {
      const dx = (e.clientX - sx) / k, dy = (e.clientY - sy) / k;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      if (grip) {
        let w = w0, x = x0;
        if (edge.includes("r")) w = Math.round(Math.max(SHEET_W[0], Math.min(SHEET_W[1], w0 + dx)));
        if (edge.includes("l")) { w = Math.round(Math.max(SHEET_W[0], Math.min(SHEET_W[1], w0 - dx))); x = x0 + (w0 - w); }
        if (edge.includes("b") && note) {
          h = Math.round(Math.max(120, Math.min(SHEET_DESK.h - 20, h0 + dy)));
          note.classList.add("has-h");
          pad.style.setProperty("--nh", `${h}px`);
        }
        it.style.width = `${w}px`;
        it.style.left = `${x}px`;
        if (pad) board.fitNotes(it);
      } else {
        it.style.left = `${Math.round(Math.max(-w0 * 0.6, Math.min(SHEET_DESK.w - w0 * 0.4, x0 + dx)))}px`;
        it.style.top = `${Math.round(Math.max(-20, Math.min(SHEET_DESK.h - 40, y0 + dy)))}px`;
      }
    };
    const up = () => {
      const win = board.win();
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      it.classList.remove("is-dragging");
      el._drag = false;
      const c = card();
      if (!moved || !c) { it.style.zIndex = z0; return; }
      const x = parseFloat(it.style.left), y = parseFloat(it.style.top), w = parseFloat(it.style.width);
      if (it.dataset.main != null) board.save({ id: c.id, ...(grip ? { w, ...(h ? { h } : {}) } : {}), folder: { ...(c.folder ?? {}), mx: x, my: y } });
      else {
        // 옮긴 종이는 맨 위 장으로 올린다
        const list = sheetsOf(c);
        const s = list.find(q => q.id === it.dataset.sheet);
        if (s) board.save({ id: c.id, sheets: [...list.filter(q => q !== s), { ...s, x, y, w, ...(h ? { h } : {}) }] });
      }
    };
    board.win().addEventListener("pointermove", move);
    board.win().addEventListener("pointerup", up);
  });
}

async function editItem(c, it) {
  if (!c) return;
  if (it.dataset.main != null) return board.editCard(c);
  const list = sheetsOf(c);
  const s = list.find(q => q.id === it.dataset.sheet);
  if (!s) return;
  const v = await sheetModal(s, "종이 고치기");
  if (v) board.save({ id: c.id, sheets: sheetsOf(board.item(c.id) ?? c).map(q => q.id === s.id ? { ...q, ...v } : q) });
}

const sheetModal = (s, title) => board.modal({ title, icon: "fa-solid fa-file-lines", fields: [
  { name: "title", label: "제목", value: s.title ?? "" },
  { name: "body", label: "내용", type: "textarea", value: s.body ?? "" },
  { name: "color", label: "종이 색", type: "swatch", choices: PAPER_COLORS, value: s.color ?? PAPER_COLORS[4] }] });

/** 새 종이: 본문 옆 빈 자리에 살짝 비뚤게 놓는다 */
async function addSheet(id) {
  const c = board.item(id);
  if (!c) return;
  const list = sheetsOf(c);
  if (list.length >= 12) return ui.notifications.warn("한 파일철에는 종이를 12장까지 넣을 수 있어요.");
  const v = await sheetModal({ color: PAPER_COLORS[(list.length + 4) % PAPER_COLORS.length] }, "종이 추가");
  if (!v) return;
  const m = mainAt(c);
  const n = list.length;
  const left = m.x > SHEET_DESK.w / 2 - 60;
  const s = { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...v, w: 220, at: Date.now(),
    x: Math.round(left ? 50 + (n % 3) * 70 + Math.random() * 30 : SHEET_DESK.w / 2 + 40 + (n % 3) * 60),
    y: Math.round(30 + (n % 4) * 55 + Math.random() * 25),
    rot: Math.round((Math.random() * 8 - 4) * 10) / 10 };
  board.save({ id: c.id, sheets: [...sheetsOf(board.item(id) ?? c), s] });
}

const turnNote = btn => {
  const pad = btn.closest(".cb-notepad");
  if (!pad) return;
  pad.dataset.page = String((Number(pad.dataset.page) || 0) + 1);
  board.fitNotes(pad.parentElement);
};

/** 본문(맨 처음 메모)을 버린다: 덧붙인 종이가 남아 있으면 가장 최근에 만든 종이가 새 본문이 되고, 하나도 없으면 파일철째 사라진다 */
async function dropMain(el, c) {
  if (!c || !board.canDelete(c)) return;
  const list = sheetsOf(c);
  if (!list.length) {
    const ok = await board.modal({ title: "파일 버리기", icon: "fa-solid fa-trash", submit: "버리기",
      extra: `<p class="cb-modal__hint">안에 남은 메모가 없어서 파일철째 사라져요. Ctrl+Z로 되돌릴 수 있어요.</p>` });
    if (!ok) return;
    const was = c.in;
    closeFolder(el, true);
    await board.remove(c.id);
    if (openId === was && !inside(was).length) setTimeout(closeContainer, 350);
    return;
  }
  const newest = list.reduce((a, b, i) => (b.at ?? i) >= (a.at ?? list.indexOf(a)) ? b : a);
  board.save({ id: c.id, type: "note", title: newest.title ?? "", body: newest.body ?? "", color: newest.color ?? null,
    w: newest.w ?? 220, h: newest.h ?? null, img: null, fields: null, form: null, uuid: null, back: null, flipped: false,
    sheets: list.filter(s => s !== newest), folder: { ...(c.folder ?? {}), mx: newest.x, my: newest.y } });
}

function closeFolder(el, taken = false) {
  el._unobserve?.();
  el.classList.remove("is-shown");
  el.classList.add("is-hiding");
  setTimeout(() => el.remove(), 320);
  if (!taken) board.root?.querySelectorAll(".cb-file.is-pulled").forEach(b => b.classList.remove("is-pulled"));
}

function styleMenu(c, ev) {
  const cur = folderOf(c);
  const { m, close } = board.menu(Object.entries(FOLDER_STYLES).map(([k, s]) => `
    <div class="crafter-note-menu__label">${s.label}</div>
    <div class="crafter-note-menu__colors">${s.colors.map(col =>
      `<button type="button" data-fs="${k}" data-fc="${col}" style="--sw:${col}" class="${cur.style === k && cur.color === col ? "is-on" : ""}" aria-label="${s.label} ${col}"></button>`).join("")}</div>`).join(""),
    ev.clientX, ev.clientY - 260);
  m.addEventListener("click", e => {
    const b = e.target.closest("button[data-fs]");
    if (!b) return;
    close();
    board.save({ id: c.id, folder: { ...(c.folder ?? {}), style: b.dataset.fs, color: b.dataset.fc } });
    const open = board.root?.querySelector(".cb-open");
    if (open) {
      open.className = `cb-open style-${b.dataset.fs} is-shown`;
      open.style.setProperty("--fc", b.dataset.fc);
    }
  });
}

/* ───────── 카드 메뉴: 바로 넣기 ───────── */

const cardMenu = () => `<div class="crafter-note-menu__label">보관하기</div>
  <div class="cb-menu__row is-wrap">${[...drawers().map(d => [d.id, containerName(d.id), "fa-box-archive"]), ["desk", "책상 위", "fa-layer-group"]].map(([id, l, ic]) =>
    `<button type="button" data-stow="${id}" title="${esc(l)}에 넣기"><i class="fa-solid ${ic}"></i> ${esc(l.slice(0, 5))}</button>`).join("")}</div>`;
function onCardMenu(b, c) {
  if (b.dataset.stow) board.save({ id: c.id, in: b.dataset.stow, inAt: Date.now() });
}

registerBoardPart({
  id: "furniture",
  render: stage => { renderFurniture(stage); fillContainer(); board.root?.querySelector(".cb-open.is-shown")?._paint?.(); },
  dropTest, highlight, drop, slotPoint, pulse, pointerDown, cardMenu, onCardMenu,
  activate: t => {
    const el = t.closest?.(".cb-drawer, .cb-pile");
    if (!el || t.closest(".cb-drawer__label")) return false;
    openContainer(el.dataset.container);
    return true;
  }
});
