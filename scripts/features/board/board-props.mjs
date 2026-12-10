import { registerBoardPart, board } from "./board.mjs";

/**
 * 소품 상자: 전화기·재떨이·머그컵을 상자에서 끌어 꺼내 보드(주로 책상 위)에 놓는다.
 *  - 도구 줄 '소품' 버튼으로 상자를 열고, 상자 안 소품을 끌어 보드에 놓으면 그 자리에 선다. 소품마다 하나씩.
 *  - 놓인 소품은 끌어서 옮기고, 상자 위로 끌어다 놓거나 오른쪽 클릭 → '상자에 넣기'로 치운다. 크기도 고른다.
 *  - 저장: 보드 저장소의 kind "prop" 항목 { prop, x, y(바닥 가운데), scale }. 모두에게 같이 보인다.
 *  - 스탠드도 소품이다. 처음엔 책상 위 제자리에 서 있고(저장 항목 없이), 상자에 넣으면 board-config.lampStowed로 기억한다.
 *    누르면(끌지 않고) 불이 켜지고 꺼진다.
 *  - 상자 머리의 '모두 꺼내기'는 상자 속 소품을 책상 위에 나란히 세우고, '모두 넣기'는 보드의 소품을 전부 상자로 불러들인다.
 */

export const PROPS = {
  lamp: { label: "스탠드", art: "lamp", w: 160, h: 210, icon: "fa-lightbulb", home: { x: 753, y: 1136 } },
  phone: { label: "전화기", art: "prop-phone", w: 250, h: 176, icon: "fa-phone", home: { x: 1050, y: 1136 } },
  mug: { label: "머그컵", art: "prop-mug", w: 170, h: 128, icon: "fa-mug-hot", home: { x: 850, y: 1136 } },
  ashtray: { label: "재떨이", art: "prop-ashtray", w: 160, h: 88, icon: "fa-smoking", home: { x: 1640, y: 1136 } }
};
const SIZES = [["작게", 0.8], ["보통", 1], ["크게", 1.25]];

let open = false;
const LAMP_ID = "prop-lamp";
const lampHome = () => ({ id: LAMP_ID, kind: "prop", prop: "lamp", ...PROPS.lamp.home, scale: 1, virtual: true });
/** 보드에 나와 있는 소품. 스탠드는 저장 항목이 없어도 넣어 두지 않았다면 제자리에 서 있다 */
const placed = () => {
  const list = board.items().filter(i => i.kind === "prop" && PROPS[i.prop]);
  if (!list.some(p => p.prop === "lamp") && !board.config().lampStowed) list.push(lampHome());
  return list;
};
/** 스탠드: 눌러서 켜고 끈다 (모두에게 같이) */
const toggleLamp = () => board.saveConfig({ lampOff: !board.config().lampOff });
/** 상자에 넣기 */
function stow(p) {
  if (p.prop === "lamp") {
    board.saveConfig({ lampStowed: true });
    if (!p.virtual && board.item(p.id)) board.remove(p.id);
    return;
  }
  board.remove(p.id);
}
/** 보드에 세우기 (새로 꺼내거나 옮기기) */
function place(prop, at, scale = 1) {
  if (prop === "lamp" && board.config().lampStowed) board.saveConfig({ lampStowed: false });
  const cur = placed().find(p => p.prop === prop);
  return board.save({ id: cur && !cur.virtual ? cur.id : `prop-${prop}`, kind: "prop", prop, scale: cur?.scale ?? scale, ...at, ...(cur && !cur.virtual ? {} : { createdAt: Date.now() }) });
}
function takeAllOut() {
  const out = new Set(placed().map(p => p.prop));
  const rest = Object.keys(PROPS).filter(k => !out.has(k));
  if (!rest.length) return ui.notifications.info("소품이 모두 보드에 나와 있어요.");
  for (const k of rest) place(k, { ...PROPS[k].home });
}
function putAllBack() {
  const list = placed();
  if (!list.length) return ui.notifications.info("보드에 나와 있는 소품이 없어요.");
  if (list.some(p => p.prop === "lamp")) board.saveConfig({ lampStowed: true });
  const ids = list.filter(p => !p.virtual && board.item(p.id)).map(p => p.id);
  if (ids.length) board.batch(ids.map(id => ({ op: "remove", id })));
}
const sizeOf = p => { const d = PROPS[p.prop], k = p.scale ?? 1; return { w: d.w * k, h: d.h * k }; };

function propHTML(p) {
  const d = PROPS[p.prop], { w, h } = sizeOf(p);
  const lamp = p.prop === "lamp";
  return `<div class="cb-propitem is-${p.prop}${lamp ? " cb-lamp" : ""}" data-prop-id="${p.id}" tabindex="0" role="button" aria-label="${d.label} (${lamp ? "Enter로 켜고 끄기, " : ""}메뉴 키로 크기·치우기)" title="${d.label} · ${lamp ? "누르면 켜고 끄기, " : ""}끌어서 옮기기, 오른쪽 클릭으로 크기·치우기"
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
      <button type="button" data-props-close title="닫기" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button></div>
    <div class="cb-propbox__all">
      <button type="button" data-props-out ${out.size >= Object.keys(PROPS).length ? "disabled" : ""}><i class="fa-solid fa-boxes-packing"></i> 모두 꺼내기</button>
      <button type="button" data-props-in ${out.size ? "" : "disabled"}><i class="fa-solid fa-box-archive"></i> 모두 넣기</button>
    </div>
    <div class="cb-propbox__items" role="list">${Object.entries(PROPS).map(([k, d]) => out.has(k)
      ? `<div class="cb-propbox__slot is-empty" role="listitem"><i class="cb-propitem is-${k} is-thumb"><i class="fa-solid ${d.icon}"></i></i><span>${d.label}<small>보드에 나와 있어요</small></span>
          <button type="button" data-props-stow="${k}" title="${d.label} 상자에 넣기"><i class="fa-solid fa-box-archive"></i> 넣기</button></div>`
      : `<div class="cb-propbox__slot" role="listitem" data-prop="${k}" title="${d.label}: 끌어서 보드에 놓기"><i class="cb-propitem is-${k} is-thumb"><i class="fa-solid ${d.icon}"></i></i><span>${d.label}<small>끌어서 꺼내요</small></span>
          <button type="button" data-props-place="${k}" title="${d.label} 제자리에 꺼내기"><i class="fa-solid fa-arrow-up-from-bracket"></i> 꺼내기</button></div>`).join("")}</div>`;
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
  let held = false;
  const hold = id && src ? setTimeout(() => { if (!ghost) { held = true; cleanup(); onMenu({ target: src, clientX: sx, clientY: sy, preventDefault() {}, stopPropagation() {} }); } }, 550) : 0;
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
    if (!ghost) { if (prop === "lamp" && id && e.type !== "pointercancel" && !held) toggleLamp(); return; }
    ghost.remove();
    if (e.type === "pointercancel") return;
    if (overBox(e.clientX, e.clientY)) { if (id) { const p = placed().find(q => q.id === id); if (p) stow(p); } return; }
    const vp = board.root.querySelector(".cb-viewport").getBoundingClientRect();
    if (e.clientX < vp.left || e.clientX > vp.right || e.clientY < vp.top || e.clientY > vp.bottom) return;
    const p = board.toStage(e.clientX, e.clientY + 6);
    const at = { x: Math.round(p.x), y: Math.round(p.y) };
    place(prop, at, scale);
  };
  w.addEventListener("pointermove", mv);
  w.addEventListener("pointerup", up);
  w.addEventListener("pointercancel", up);
}

function onBoxDown(ev) {
  if (ev.target.closest("[data-props-close]")) { open = false; renderBox(); return; }
  if (ev.target.closest("[data-props-out]:not(:disabled)")) { ev.preventDefault(); takeAllOut(); return; }
  if (ev.target.closest("[data-props-in]:not(:disabled)")) { ev.preventDefault(); putAllBack(); return; }
  const one = ev.target.closest("[data-props-stow], [data-props-place]");
  if (one) {
    ev.preventDefault();
    if (one.dataset.propsPlace) place(one.dataset.propsPlace, { ...PROPS[one.dataset.propsPlace].home });
    else { const p = placed().find(q => q.prop === one.dataset.propsStow); if (p) stow(p); }
    return;
  }
  const slot = ev.target.closest(".cb-propbox__slot[data-prop]");
  if (slot && ev.button === 0) drag(ev, { prop: slot.dataset.prop, src: slot });
}

function capturePointer(ev) {
  const el = ev.target.closest(".cb-props .cb-propitem");
  if (!el || ev.button !== 0) return false;
  const p = placed().find(q => q.id === el.dataset.propId);
  if (!p) return false;
  drag(ev, { prop: p.prop, scale: p.scale ?? 1, id: p.id, src: el });
  return true;
}

function onMenu(ev) {
  const el = ev.target.closest(".cb-propitem");
  const p = el && placed().find(q => q.id === el.dataset.propId);
  if (!p) return;
  ev.preventDefault();
  ev.stopPropagation();
  const { m, close } = board.menu(`<div class="crafter-note-menu__label">${PROPS[p.prop].label} 크기</div>
    ${p.prop === "lamp" ? `<button type="button" data-lamp-toggle><i class="fa-solid fa-lightbulb"></i> ${board.config().lampOff ? "켜기" : "끄기"}</button>` : ""}
    ${SIZES.map(([l, k]) => `<button type="button" data-scale="${k}" class="${(p.scale ?? 1) === k ? "is-on" : ""}">${l}</button>`).join("")}
    <button type="button" data-stow><i class="fa-solid fa-box"></i> 상자에 넣기</button>`, ev.clientX, ev.clientY);
  m.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.hasAttribute("data-stow")) stow(p);
    else if (b.hasAttribute("data-lamp-toggle")) toggleLamp();
    else place(p.prop, { x: p.x, y: p.y, scale: Number(b.dataset.scale) });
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
    if (el.classList.contains("is-lamp")) { toggleLamp(); return true; }
    const r = el.getBoundingClientRect();
    onMenu({ target: el, clientX: r.left + r.width / 2, clientY: r.bottom, preventDefault() {}, stopPropagation() {} });
    return true;
  },
  onClose: () => { open = false; }
});
