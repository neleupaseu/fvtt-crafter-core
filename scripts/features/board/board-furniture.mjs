import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board, TYPE_LABEL, CORK } from "./board.mjs";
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

export const DESK = { x: 520, y: 1220, w: 1260 };
export const PILE = { x: 1290, w: 380 };
export const CAB = { x: 1930, y: 1000, w: 360, h: 460 };
const DRAWERS = [
  { id: "cab-1", label: "인물" },
  { id: "cab-2", label: "사건" },
  { id: "cab-3", label: "증거" }
];
const DRAWER_TOP = 22, DRAWER_H = 132, DRAWER_GAP = 8;
const drawerY = i => CAB.y + DRAWER_TOP + i * (DRAWER_H + DRAWER_GAP);

export const FOLDER_STYLES = {
  manila: { label: "클래식 파일철 (노란 마닐라)", colors: ["#E6C46E", "#D9A94E", "#E8D9A8", "#C9B27A"] },
  clear: { label: "투명 폴대 파일", colors: ["#3478D4", "#D63A3A", "#3BAA5C", "#2B2B2B", "#8E5BD0", "#F28C28"] },
  kraft: { label: "마분지 종이 파일", colors: ["#B48A5A", "#9C7148", "#C7A57A", "#7E6046"] },
  bundle: { label: "얇은 종이 묶음", colors: ["#F6F3EA", "#FFF3A3", "#FFD6E0", "#CFE6FF"] }
};
const defaultStyle = c => c.type === "note" ? "bundle" : c.type === "doc" ? "manila" : c.type === "handout" ? "clear" : "kraft";
export const folderOf = c => {
  const style = FOLDER_STYLES[c.folder?.style] ? c.folder.style : defaultStyle(c);
  return { style, color: c.folder?.color || FOLDER_STYLES[style].colors[0] };
};

const containerName = id => id === "desk" ? "책상 위 서류 더미" : (board.item(`label-${id}`)?.text ?? DRAWERS.find(d => d.id === id)?.label ?? "서랍");
const inside = id => board.cards().filter(c => c.in === id).sort((a, b) => (a.inAt ?? 0) - (b.inAt ?? 0));
const pileHeight = n => n ? Math.min(250, 10 + n * 9) : 0;

/* ───────── 정면 모습 ───────── */

function renderFurniture(stage) {
  const box = stage.querySelector(".cb-furniture");
  if (!box.dataset.built) {
    box.dataset.built = "1";
    box.innerHTML = `
      <div class="cb-desk" style="left:${DESK.x}px;top:${DESK.y}px;width:${DESK.w}px">
        <div class="cb-desk__top"></div><div class="cb-desk__apron"><span></span><span></span></div>
        <div class="cb-desk__leg is-l"></div><div class="cb-desk__leg is-r"></div>
      </div>
      <div class="cb-pile" data-container="desk" style="left:${PILE.x}px;top:${DESK.y}px;width:${PILE.w}px">
        <div class="cb-pile__stack"></div>
        <div class="cb-pile__tray"></div>
        <div class="cb-pile__tag"></div>
      </div>
      <div class="cb-cabinet" style="left:${CAB.x}px;top:${CAB.y}px;width:${CAB.w}px;height:${CAB.h}px">
        <div class="cb-cabinet__cap"></div>
        ${DRAWERS.map((d, i) => `<div class="cb-drawer" data-container="${d.id}" style="top:${drawerY(i) - CAB.y}px;height:${DRAWER_H}px">
          <button type="button" class="cb-drawer__label" data-rename="${d.id}" title="이름표 바꾸기"><span></span><small></small></button>
          <div class="cb-drawer__pull"></div>
        </div>`).join("")}
        <div class="cb-cabinet__plinth"></div>
      </div>`;
  }
  for (const d of DRAWERS) {
    const el = box.querySelector(`.cb-drawer[data-container="${d.id}"]`);
    const n = inside(d.id).length;
    el.querySelector(".cb-drawer__label span").textContent = containerName(d.id);
    el.querySelector(".cb-drawer__label small").textContent = n ? `${n}` : "";
    el.title = `${containerName(d.id)} 서랍 · 파일 ${n}개 · 누르면 열기`;
  }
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
  pile.querySelector(".cb-pile__tag").textContent = n ? `서류 더미 · ${n}` : "서류 더미 (여기에 놓기)";
  pile.title = n ? `책상 위 서류 ${n}개 · 누르면 보기` : "카드를 끌어 여기에 놓으면 책상 위에 쌓여요";
}

/* ───────── 끌어 넣기 ───────── */

function dropTest(p, card) {
  if (card.kind !== "card") return null;
  if (p.x >= CAB.x && p.x <= CAB.x + CAB.w) {
    for (let i = 0; i < DRAWERS.length; i++) {
      const y = drawerY(i);
      if (p.y >= y && p.y <= y + DRAWER_H) return { key: DRAWERS[i].id, container: DRAWERS[i].id };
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
  const i = DRAWERS.findIndex(d => d.id === container);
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

/* ───────── 위에서 본 서랍·서류 더미 ───────── */

let openId = null;

const STYLE_ICON = { doc: "fa-solid fa-file-lines", image: "fa-solid fa-image", map: "fa-solid fa-map", handout: "fa-solid fa-book-open", note: "fa-solid fa-note-sticky" };

function folderStrip(c, i, n, isPile) {
  const f = folderOf(c);
  const title = esc(c.title || (c.type === "doc" ? formOf(c).label : TYPE_LABEL[c.type]));
  const tabAt = 8 + ((i * 23) % 60);   // 탭 자리를 파일마다 조금씩 엇갈리게
  const tilt = isPile ? (((i * 47) % 9) - 4) * 0.6 : (((i * 31) % 5) - 2) * 0.25;
  return `<button type="button" class="cb-file style-${f.style}" data-card="${c.id}" style="--fc:${esc(f.color)};--tab:${tabAt}%;--tilt:${tilt}deg;--i:${i}">
    <span class="cb-file__in"><span class="cb-file__body"></span>
    <span class="cb-file__tab"><i class="${STYLE_ICON[c.type] ?? STYLE_ICON.note}"></i><b>${title}</b></span></span>
  </button>`;
}

function openContainer(id) {
  const root = board.root;
  if (!root) return;
  root.querySelector(".cb-overlay")?.remove();
  openId = id;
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
      <div class="cb-tray__box"><div class="cb-tray__inner"><div class="cb-tray__files"></div></div></div>
      <p class="cb-tray__hint">파일에 마우스를 올리면 이름이 보여요. 누르면 꺼내서 펼쳐요.</p>
    </div>`;
  root.append(el);
  fillContainer();
  requestAnimationFrame(() => el.classList.add("is-open"));
  el.addEventListener("pointerdown", ev => { if (ev.target === el) closeContainer(); });
  el.querySelector("[data-close]").addEventListener("click", closeContainer);
  el.querySelector("[data-rename]")?.addEventListener("click", () => rename(id));
  const files = el.querySelector(".cb-tray__files");
  files.addEventListener("pointermove", ev => wave(files, ev));
  files.addEventListener("pointerleave", () => wave(files, null));
  files.addEventListener("click", ev => {
    const b = ev.target.closest(".cb-file");
    if (b) pullOut(b);
  });
  el.addEventListener("keydown", ev => { if (ev.key === "Escape") closeContainer(); });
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
    ? list.map((c, i) => folderStrip(c, i, list.length, isPile)).join("") + (isPile ? "" : `<div class="cb-tray__follower" aria-hidden="true"></div>`)
    : `<div class="cb-tray__empty">${isPile ? "카드를 책상 위 서류 더미로 끌어 놓으면 여기에 쌓여요." : "카드를 이 서랍으로 끌어 놓으면 파일철로 보관돼요."}</div>`;
}

/** 마우스 쪽 파일이 들리고 주변 파일이 조금씩 비켜 선다 */
function wave(files, ev) {
  const items = [...files.querySelectorAll(".cb-file:not(.is-pulled)")];
  if (!ev) { items.forEach(b => { b.style.removeProperty("--lift"); b.style.removeProperty("--push"); b.classList.remove("is-hot"); }); return; }
  const rects = items.map(b => b.getBoundingClientRect());
  let hot = -1, best = Infinity;
  rects.forEach((r, i) => { const d = Math.abs(ev.clientY - (r.top + r.height / 2)); if (d < best) { best = d; hot = i; } });
  const bx = files.getBoundingClientRect();
  const sway = ((ev.clientX - bx.left) / bx.width - 0.5) * 6;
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
  if (!el) return;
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

function showFolder(c) {
  const overlay = board.root?.querySelector(".cb-overlay");
  if (!overlay) return;
  overlay.querySelector(".cb-open")?.remove();
  const f = folderOf(c);
  const w = c.w || 260;
  const scale = Math.min(1.25, 380 / w);
  const el = board.doc().createElement("div");
  el.className = `cb-open style-${f.style}`;
  el.style.setProperty("--fc", f.color);
  el.innerHTML = `<div class="cb-open__folder">
      <div class="cb-open__cover"><span class="cb-open__tabtext">${esc(c.title || TYPE_LABEL[c.type])}</span></div>
      <div class="cb-open__page"><div class="cb-open__card" style="width:${w}px;transform:scale(${scale.toFixed(3)})">${board.cardHTML(c)}</div></div>
    </div>
    <div class="cb-open__actions">
      <button type="button" data-out class="is-primary"><i class="fa-solid fa-thumbtack"></i> 보드에 꺼내 붙이기</button>
      <button type="button" data-style><i class="fa-solid fa-folder"></i> 파일철 바꾸기</button>
      ${board.canDelete(c) ? `<button type="button" data-del class="is-danger"><i class="fa-solid fa-trash"></i></button>` : ""}
      <button type="button" data-back><i class="fa-solid fa-rotate-left"></i> 다시 넣기</button>
    </div>`;
  overlay.append(el);
  const inner = el.querySelector(".cb-open__card");
  requestAnimationFrame(() => {
    // 내용이 길면 펼친 쪽 높이에 맞게 더 줄인다
    const page = el.querySelector(".cb-open__page");
    const h = inner.offsetHeight * scale;
    if (h > page.clientHeight - 20) inner.style.transform = `scale(${(scale * (page.clientHeight - 20) / h).toFixed(3)})`;
    el.classList.add("is-shown");
  });
  el.querySelector("[data-back]").addEventListener("click", () => closeFolder(el));
  el.querySelector("[data-out]").addEventListener("click", () => {
    closeFolder(el, true);
    const n = board.cards().filter(k => !k.in).length;
    board.save({ id: c.id, in: null, outAt: Date.now(), x: CORK.x + 200 + (n % 8) * 60, y: CORK.y + CORK.h - 330 - (n % 3) * 30 });
  });
  el.querySelector("[data-style]").addEventListener("click", ev => styleMenu(c, ev));
  el.querySelector("[data-del]")?.addEventListener("click", async () => {
    const ok = await board.modal({ title: "파일 버리기", icon: "fa-solid fa-trash", submit: "버리기",
      extra: `<p class="cb-modal__hint">'${esc(c.title || TYPE_LABEL[c.type])}'을(를) 버릴까요? 되돌릴 수 없어요.</p>` });
    if (!ok) return;
    closeFolder(el, true);
    board.remove(c.id);
  });
}

function closeFolder(el, taken = false) {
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
    board.save({ id: c.id, folder: { style: b.dataset.fs, color: b.dataset.fc } });
    const open = board.root?.querySelector(".cb-open");
    if (open) {
      open.className = `cb-open style-${b.dataset.fs} is-shown`;
      open.style.setProperty("--fc", b.dataset.fc);
    }
  });
}

/* ───────── 카드 메뉴: 바로 넣기 ───────── */

const cardMenu = () => `<div class="crafter-note-menu__label">보관하기</div>
  <div class="cb-menu__row">${[...DRAWERS.map(d => [d.id, containerName(d.id)]), ["desk", "서류 더미"]].map(([id, l]) =>
    `<button type="button" data-stow="${id}" title="${esc(l)}에 넣기">${esc(l.slice(0, 4))}</button>`).join("")}</div>`;
function onCardMenu(b, c) {
  if (b.dataset.stow) board.save({ id: c.id, in: b.dataset.stow, inAt: Date.now() });
}

registerBoardPart({
  id: "furniture",
  render: stage => { renderFurniture(stage); fillContainer(); },
  dropTest, highlight, drop, slotPoint, pulse, pointerDown, cardMenu, onCardMenu
});
