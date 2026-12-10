import { registerBoardPart, board } from "./board.mjs";

/**
 * 소품 상자: 전화기·재떨이·머그컵을 상자에서 끌어 꺼내 보드(주로 책상 위)에 놓는다.
 *  - 도구 줄 '소품' 버튼으로 상자를 열고, 상자 안 소품을 끌어 보드에 놓으면 그 자리에 선다. 소품마다 하나씩.
 *  - 놓인 소품은 끌어서 옮기고, 상자 위로 끌어다 놓거나 오른쪽 클릭 → '상자에 넣기'로 치운다. 크기도 고른다.
 *  - 저장: 보드 저장소의 kind "prop" 항목 { prop, x, y(바닥 가운데), scale }. 모두에게 같이 보인다.
 */

export const PROPS = {
  phone: { label: "전화기", art: "prop-phone", w: 125, h: 88, icon: "fa-phone" },
  mug: { label: "머그컵", art: "prop-mug", w: 85, h: 64, icon: "fa-mug-hot" },
  ashtray: { label: "재떨이", art: "prop-ashtray", w: 80, h: 44, icon: "fa-smoking" }
};
const SIZES = [["작게", 0.8], ["보통", 1], ["크게", 1.25]];

let open = false;
const placed = () => board.items().filter(i => i.kind === "prop" && PROPS[i.prop]);
const sizeOf = p => { const d = PROPS[p.prop], k = p.scale ?? 1; return { w: d.w * k, h: d.h * k }; };

function propHTML(p) {
  const d = PROPS[p.prop], { w, h } = sizeOf(p);
  return `<div class="cb-propitem is-${p.prop}" data-prop-id="${p.id}" tabindex="0" role="button" aria-label="${d.label} (메뉴 키로 크기·치우기)" title="${d.label} · 끌어서 옮기기, 오른쪽 클릭으로 크기·치우기"
    style="left:${(p.x - w / 2).toFixed(1)}px;top:${(p.y - h).toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px"><i class="fa-solid ${d.icon}"></i></div>`;
}

function render(stage) {
  let layer = stage.querySelector(".cb-props");
  if (!layer) {
    layer = board.doc().createElement("div");
    layer.className = "cb-props";
    stage.querySelector(".cb-furniture")?.after(layer);
    layer.addEventListener("contextmenu", onMenu);
  }
  const html = placed().map(propHTML).join("");
  if (layer.dataset.html !== html) { layer.innerHTML = html; layer.dataset.html = html; }
  renderBox();
}

/* ───────── 상자 ───────── */

function renderBox() {
  const host = board.root?.querySelector(".crafter-board");
  if (!host) return;
  board.root.querySelector("[data-props-toggle]")?.classList.toggle("is-on", open);
  let box = host.querySelector(".cb-propbox");
  if (!open) { box?.remove(); return; }
  if (!box) {
    box = board.doc().createElement("div");
    box.className = "cb-propbox";
    host.append(box);
    box.addEventListener("pointerdown", onBoxDown);
  }
  const out = new Set(placed().map(p => p.prop));
  const html = `<div class="cb-propbox__head"><i class="fa-solid fa-box-open"></i> 소품 상자<span>끌어서 꺼내요 · 다시 넣으려면 여기로 끌어 오세요</span>
      <button type="button" data-props-close title="닫기"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="cb-propbox__items">${Object.entries(PROPS).map(([k, d]) => out.has(k)
      ? `<div class="cb-propbox__slot is-empty" title="${d.label}: 보드에 나와 있어요"><i class="fa-solid ${d.icon}"></i><span>${d.label}</span></div>`
      : `<div class="cb-propbox__slot" data-prop="${k}" title="${d.label}: 끌어서 꺼내기"><i class="cb-propitem is-${k} is-thumb"><i class="fa-solid ${d.icon}"></i></i><span>${d.label}</span></div>`).join("")}</div>`;
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}

const overBox = (x, y) => {
  const r = board.root?.querySelector(".cb-propbox")?.getBoundingClientRect();
  return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

/** 끄는 동안 커서를 따라다니는 그림(보드 배율에 맞춤) */
function makeGhost(prop, scale) {
  const host = board.root.querySelector(".crafter-board");
  const k = Number(board.root.style.getPropertyValue("--cb-scale")) || 1;
  const d = PROPS[prop];
  const g = board.doc().createElement("div");
  g.className = `cb-propitem is-${prop} is-ghost`;
  g.innerHTML = `<i class="fa-solid ${d.icon}"></i>`;
  g.style.width = `${d.w * scale * k}px`;
  g.style.height = `${d.h * scale * k}px`;
  host.append(g);
  const hr = host.getBoundingClientRect();
  return {
    el: g,
    move: (x, y) => { g.style.left = `${x - hr.left - d.w * scale * k / 2}px`; g.style.top = `${y - hr.top - d.h * scale * k + 6}px`; },
    remove: () => g.remove()
  };
}

function drag(ev, { prop, scale = 1, id = null, src = null }) {
  ev.preventDefault();
  ev.stopPropagation();
  const w = board.win();
  const sx = ev.clientX, sy = ev.clientY;
  let ghost = null;
  // 터치: 움직이지 않고 꾹 누르면 메뉴
  const hold = id && src ? setTimeout(() => { if (!ghost) { cleanup(); onMenu({ target: src, clientX: sx, clientY: sy, preventDefault() {}, stopPropagation() {} }); } }, 550) : 0;
  const box = () => board.root?.querySelector(".cb-propbox");
  const mv = e => {
    if (!ghost && Math.hypot(e.clientX - sx, e.clientY - sy) < 4) return;
    if (!ghost) { clearTimeout(hold); ghost = makeGhost(prop, scale); src?.classList.add("is-lifted"); board.root.classList.add("is-propping"); }
    ghost.move(e.clientX, e.clientY);
    box()?.classList.toggle("is-target", !!id && overBox(e.clientX, e.clientY));
  };
  const cleanup = () => {
    clearTimeout(hold);
    w.removeEventListener("pointermove", mv);
    w.removeEventListener("pointerup", up);
    w.removeEventListener("pointercancel", up);
  };
  const up = e => {
    cleanup();
    board.root?.classList.remove("is-propping");
    box()?.classList.remove("is-target");
    src?.classList.remove("is-lifted");
    if (!ghost) return;
    ghost.remove();
    if (e.type === "pointercancel") return;
    if (overBox(e.clientX, e.clientY)) { if (id) board.remove(id); return; }
    const vp = board.root.querySelector(".cb-viewport").getBoundingClientRect();
    if (e.clientX < vp.left || e.clientX > vp.right || e.clientY < vp.top || e.clientY > vp.bottom) return;
    const p = board.toStage(e.clientX, e.clientY + 6);
    const at = { x: Math.round(p.x), y: Math.round(p.y) };
    if (id) board.save({ id, ...at });
    else board.save({ id: `prop-${prop}`, kind: "prop", prop, scale, ...at, createdAt: Date.now() });
  };
  w.addEventListener("pointermove", mv);
  w.addEventListener("pointerup", up);
  w.addEventListener("pointercancel", up);
}

function onBoxDown(ev) {
  if (ev.target.closest("[data-props-close]")) { open = false; renderBox(); return; }
  const slot = ev.target.closest(".cb-propbox__slot[data-prop]");
  if (slot && ev.button === 0) drag(ev, { prop: slot.dataset.prop, src: slot });
}

function capturePointer(ev) {
  const el = ev.target.closest(".cb-props .cb-propitem");
  if (!el || ev.button !== 0) return false;
  const p = board.item(el.dataset.propId);
  if (!p) return false;
  drag(ev, { prop: p.prop, scale: p.scale ?? 1, id: p.id, src: el });
  return true;
}

function onMenu(ev) {
  const el = ev.target.closest(".cb-propitem");
  const p = el && board.item(el.dataset.propId);
  if (!p) return;
  ev.preventDefault();
  ev.stopPropagation();
  const { m, close } = board.menu(`<div class="crafter-note-menu__label">${PROPS[p.prop].label} 크기</div>
    ${SIZES.map(([l, k]) => `<button type="button" data-scale="${k}" class="${(p.scale ?? 1) === k ? "is-on" : ""}">${l}</button>`).join("")}
    <button type="button" data-stow><i class="fa-solid fa-box"></i> 상자에 넣기</button>`, ev.clientX, ev.clientY);
  m.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.hasAttribute("data-stow")) board.remove(p.id);
    else board.save({ id: p.id, scale: Number(b.dataset.scale) });
  });
}

registerBoardPart({
  id: "props",
  render, capturePointer,
  toolbar: () => `<button type="button" data-props-toggle><i class="fa-solid fa-box-open"></i> 소품</button>`,
  onToolbar: b => { if (b.hasAttribute("data-props-toggle")) { open = !open; renderBox(); } },
  activate: t => {
    const el = t.closest?.(".cb-props .cb-propitem");
    if (!el) return false;
    const r = el.getBoundingClientRect();
    onMenu({ target: el, clientX: r.left + r.width / 2, clientY: r.bottom, preventDefault() {}, stopPropagation() {} });
    return true;
  },
  onClose: () => { open = false; }
});
