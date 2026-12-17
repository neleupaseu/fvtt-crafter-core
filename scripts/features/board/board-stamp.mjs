import { colorName } from "../../ui/string-art.mjs";
import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board } from "./board.mjs";
import { newId } from "../../net/world-store.mjs";

/**
 * 도장: 보드나 카드 위에 '쾅' 찍는다. 내용마다 도장 모양이 다르고, 잉크가 덜 묻은 자리·번짐이 보인다.
 *  - 카드 위에 찍으면 카드에 붙어서 같이 움직인다(card, x/y는 카드 안 좌표). 빈 보드에 찍으면 보드 좌표.
 *  - 저장: 보드 저장소의 kind "stamp" 항목.
 */

const RED = "#B3261E";
export const STAMP_COLORS = ["#B3261E", "#1F4FA0", "#1E6B3A", "#2A2622", "#7A2E8C", "#C46A12"];

/* 각 도장: w×h(보드 px), svg 내용(색은 currentColor). 글자는 도장답게 굵은 글꼴 + 자간 */
/** 글자 폭 어림값(굵은 글꼴): 한글·한자는 글자 크기만큼, 영문 대문자는 0.72배, 그 밖은 0.5배 */
const textW = (text, size) => [...String(text)].reduce((a, ch) => a + size * (/[\u3131-\uD7A3\u4E00-\u9FFF]/.test(ch) ? 1 : /[A-Z0-9?!★#]/.test(ch) ? 0.72 : /\s/.test(ch) ? 0.3 : 0.55), 0);
/* 글자는 자리(fit)보다 길 때만 줄여 맞춘다. 짧은 글자를 좌우로 늘려 비율을 깨지 않는다 */
const T = (x, y, size, text, extra = "", fit = 0, anchor = "middle") =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" dominant-baseline="central" font-family="'Arial Black','Impact','Noto Sans KR',sans-serif" font-weight="900" fill="currentColor" ${fit && textW(text, size) > fit ? `textLength="${fit}" lengthAdjust="spacingAndGlyphs"` : ""} ${extra}>${esc(text)}</text>`;
/** 빈칸에 손으로 써 넣은 듯한 글자: 칸 왼쪽부터, 길면 칸 폭에 맞춰 줄인다 */
const fill = (x, y, size, text, fit) => text ? T(x, y, size, text, `font-family="'Nanum Pen Script','Noto Sans KR',sans-serif" font-weight="400" style="font-weight:400"`, fit, "start") : "";
const parts = (s, n) => String(s.text ?? "").split("/").map(t => t.trim()).concat(Array(n).fill("")).slice(0, n);
const ringText = (id, r, text, size) => `<defs><path id="${id}" d="M60,60 m-${r},0 a${r},${r} 0 1,1 ${r * 2},0 a${r},${r} 0 1,1 -${r * 2},0"/></defs>
  <text font-size="${size}" font-family="'Arial Black','Noto Sans KR',sans-serif" font-weight="900" fill="currentColor" letter-spacing="2"><textPath href="#${id}" startOffset="0">${esc(text)}</textPath></text>`;
const star = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.42 : r; pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`); }
  return `<polygon points="${pts.join(" ")}" fill="currentColor"/>`;
};

export const STAMPS = {
  ok: { label: "O (맞음)", w: 120, h: 120, svg: () => `<circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" stroke-width="13"/><circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" stroke-width="3"/>` },
  no: { label: "X (아님)", w: 120, h: 120, svg: () => `<path d="M18,22 L102,98 M100,18 L20,102" stroke="currentColor" stroke-width="17" stroke-linecap="square"/>` },
  question: { label: "? (의문)", w: 120, h: 120, svg: () => `<circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" stroke-width="7"/>${T(60, 63, 78, "?")}` },
  secret: { label: "SECRET", w: 260, h: 78, svg: () => `<rect x="5" y="5" width="250" height="68" fill="none" stroke="currentColor" stroke-width="6"/><rect x="13" y="13" width="234" height="52" fill="none" stroke="currentColor" stroke-width="2"/>${T(130, 40, 40, "SECRET", "", 200)}` },
  topsecret: { label: "TOP SECRET", w: 330, h: 92, svg: () => `<rect x="6" y="6" width="318" height="80" fill="none" stroke="currentColor" stroke-width="10"/>${T(165, 47, 50, "TOP SECRET", "", 286)}` },
  confidential: { label: "CONFIDENTIAL", w: 330, h: 74, svg: () => `<rect x="5" y="5" width="320" height="64" rx="14" fill="none" stroke="currentColor" stroke-width="5"/>${T(165, 38, 34, "CONFIDENTIAL", "", 292)}` },
  classified: { label: "CLASSIFIED", w: 320, h: 84, svg: () => `<rect x="5" y="5" width="310" height="74" fill="none" stroke="currentColor" stroke-width="5"/>
    <path d="M14,14 l24,0 l-24,24z M306,70 l-24,0 l24,-24z" fill="currentColor"/>${T(160, 43, 40, "CLASSIFIED", "", 236)}` },
  approved: { label: "APPROVED (승인 인장)", w: 130, h: 130, view: "0 0 120 120", svg: () => `<circle cx="60" cy="60" r="55" fill="none" stroke="currentColor" stroke-width="5"/><circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" stroke-width="2.5"/>
    ${ringText("ap", 44, "APPROVED ★ APPROVED ★", 12.5)}${star(60, 60, 20)}` },
  denied: { label: "DENIED (기각)", w: 250, h: 84, svg: () => `<g transform="rotate(-8 125 42)"><rect x="8" y="10" width="234" height="64" fill="none" stroke="currentColor" stroke-width="8"/>${T(125, 43, 44, "DENIED", "", 196)}</g>` },
  evidence: { label: "EVIDENCE (증거)", w: 270, h: 120, slot: "사건 번호 / 날짜 (예: 23-117 / 3월 2일)", svg: s => `<rect x="5" y="5" width="260" height="110" fill="none" stroke="currentColor" stroke-width="5"/>
    <rect x="5" y="5" width="260" height="38" fill="currentColor"/>${T(135, 25, 28, "EVIDENCE", `style="fill:var(--stamp-paper,#f3eee2)"`, 190)}
    ${T(48, 66, 15, "CASE NO.")}<line x1="92" y1="74" x2="252" y2="74" stroke="currentColor" stroke-width="2"/>
    ${T(38, 96, 15, "DATE")}<line x1="66" y1="104" x2="252" y2="104" stroke="currentColor" stroke-width="2"/>
    ${fill(98, 63, 24, parts(s, 2)[0], 150)}${fill(72, 93, 24, parts(s, 2)[1], 176)}` },
  urgent: { label: "URGENT (긴급)", w: 280, h: 84, svg: () => `<rect x="5" y="5" width="270" height="74" fill="none" stroke="currentColor" stroke-width="6" stroke-dasharray="20 8"/>
    <path d="M30,62 l14,-38 l14,38z M222,62 l14,-38 l14,38z" fill="currentColor"/>${T(140, 43, 38, "URGENT", "", 150)}` },
  closed: { label: "CASE CLOSED (종결)", w: 300, h: 120, svg: () => `<ellipse cx="150" cy="60" rx="143" ry="54" fill="none" stroke="currentColor" stroke-width="6"/><ellipse cx="150" cy="60" rx="130" ry="43" fill="none" stroke="currentColor" stroke-width="2"/>
    ${T(150, 45, 22, "CASE", "", 96)}${T(150, 76, 34, "CLOSED", "", 200)}` },
  bureau: { label: "수사국 인장", w: 150, h: 150, view: "0 0 120 120", svg: () => `<circle cx="60" cy="60" r="56" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 2.5"/>
    <circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" stroke-width="2"/>${ringText("bu", 41, "· INVESTIGATION BUREAU · CASE FILE ", 9.6)}
    ${star(60, 54, 15)}<path d="M40,74 h40" stroke="currentColor" stroke-width="3"/><text x="60" y="84" font-size="8" text-anchor="middle" font-family="'Arial Black',sans-serif" font-weight="900" fill="currentColor" letter-spacing="1.5">OFFICIAL</text>` },
  seal: { label: "확인 인감 (네모)", w: 110, h: 110, svg: () => `<rect x="6" y="6" width="98" height="98" rx="8" fill="none" stroke="currentColor" stroke-width="7"/>
    <text x="55" y="39" font-size="34" text-anchor="middle" dominant-baseline="central" font-family="'Noto Serif KR',serif" font-weight="900" fill="currentColor">確</text>
    <text x="55" y="77" font-size="34" text-anchor="middle" dominant-baseline="central" font-family="'Noto Serif KR',serif" font-weight="900" fill="currentColor">認</text>` },
  triangle: { label: "세모 (안에 글자)", w: 150, h: 134, slot: "세모 안에 쓸 글자 (예: 위험 · '/'로 두 줄)", svg: s => {
    const [a, b] = String(s.text || "!").split("/").map(t => t.trim()).filter(Boolean).concat([""]).slice(0, 2);
    const one = !b;
    return `<path d="M75,8 L144,127 L6,127 Z" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/>
      <path d="M75,30 L125,117 L25,117 Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
      ${one ? T(75, 88, a.length > 3 ? 20 : 30, a.slice(0, 10), "", 70) : `${T(75, 78, 18, a.slice(0, 10), "", 56)}${T(75, 102, 18, b.slice(0, 12), "", 80)}`}`;
  } },
  custom: { label: "직접 쓰기", w: 0, h: 84, slot: "직접 쓸 글자 (예: WANTED)", svg: s => {
    const text = (s.text || "MEMO").slice(0, 18);
    const w = customW(s);
    return `<rect x="5" y="5" width="${w - 10}" height="74" fill="none" stroke="currentColor" stroke-width="6"/>${T(w / 2, 43, 36, text, "", w - 44)}`;
  } }
};

/** 직접 쓰기 도장 폭: 글자 폭에 맞춘다 */
function customW(s) { return Math.round(Math.max(140, 50 + textW((s.text || "MEMO").slice(0, 18), 36))); }
const sizeOf = s => {
  const def = STAMPS[s.stamp] ?? STAMPS.secret;
  const w = def.w || customW(s);
  return { w: w * (s.scale ?? 1), h: def.h * (s.scale ?? 1), vw: w, vh: def.h };
};

export function stampSVG(s, cls = "") {
  const def = STAMPS[s.stamp] ?? STAMPS.secret;
  const { w, h, vw, vh } = sizeOf(s);
  const seed = (s.seed ?? 0) % 4;
  return `<svg class="cb-stamp__art ${cls}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" viewBox="${def.view ?? `0 0 ${vw} ${vh}`}" style="color:${esc(s.color || RED)}"><g filter="url(#cb-stamp-ink-${seed})">${def.svg(s)}</g></svg>`;
}

/* 잉크 질감 필터 4벌(번갈아 써서 도장마다 덜 묻은 자리가 다르게) */
const FILTERS = `<svg class="cb-stamp-defs" width="0" height="0" aria-hidden="true"><defs>${[3, 11, 23, 37].map((seed, i) => `
  <filter id="cb-stamp-ink-${i}" x="-10%" y="-10%" width="120%" height="120%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${seed}" result="grain"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed + 5}" result="blot"/>
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.6" result="rough"/>
    <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.7 1.6" result="specks"/>
    <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2 1.95" result="patch"/>
    <feComposite in="rough" in2="specks" operator="in" result="a"/>
    <feComposite in="a" in2="patch" operator="in"/>
  </filter>`).join("")}</defs></svg>`;

let mode = null;   // null | "stamp" | "erase"
let pick = { stamp: "secret", color: RED, text: "", scale: 1 };
let ghost = null;

const stamps = () => board.items().filter(i => i.kind === "stamp");

/* 쾅 연출은 처음 나타난 도장에 한 번만. 다시 그릴 때(다른 도장 추가, 카드 갱신)는 있던 요소를 그대로 둬서 다시 찍히는 것처럼 보이지 않게 한다 */
const played = new Set();
let primed = false;
const stampKey = s => `${s.x}|${s.y}|${s.rot}|${s.scale}|${s.color}|${s.stamp}|${s.text ?? ""}|${s.seed}`;
function sync(box, list) {
  const have = new Map([...box.children].filter(e => e.dataset.stamp).map(e => [e.dataset.stamp, e]));
  const now = Date.now();
  let prev = null;
  for (const s of list) {
    let el = have.get(s.id);
    have.delete(s.id);
    const key = stampKey(s);
    if (!el) {
      el = board.doc().createElement("div");
      el.className = "cb-stamp";
      el.dataset.stamp = s.id;
      // 방금 찍힌 것(내 시계와 크게 어긋나도 15초 안)이고 아직 연출하지 않았을 때만
      if (primed && !played.has(s.id) && Math.abs(now - (s.createdAt ?? 0)) < 15000) {
        el.classList.add("is-new");
        el.addEventListener("animationend", () => el.classList.remove("is-new"), { once: true });
      }
    }
    played.add(s.id);
    if (el.dataset.key !== key) {
      const { w, h } = sizeOf(s);
      el.dataset.key = key;
      el.style.left = `${(s.x - w / 2).toFixed(1)}px`;
      el.style.top = `${(s.y - h / 2).toFixed(1)}px`;
      el.style.setProperty("--srot", `${s.rot ?? 0}deg`);
      el.innerHTML = stampSVG(s);
    }
    if (prev ? el.previousElementSibling !== prev : box.firstElementChild !== el) prev ? prev.after(el) : box.prepend(el);
    prev = el;
  }
  for (const el of have.values()) el.remove();
}

function render(stage) {
  if (!stage.querySelector(".cb-stamp-defs")) stage.insertAdjacentHTML("beforeend", FILTERS);
  let layer = stage.querySelector(".cb-stamplayer");
  if (!layer) {
    layer = board.doc().createElement("div");
    layer.className = "cb-stamplayer";
    stage.querySelector(".cb-ink")?.after(layer);
  }
  const all = stamps().sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  sync(layer, all.filter(s => !s.card));
  // 카드에 찍힌 도장은 카드 안에 넣어서 카드와 같이 움직이고 뒤집힌다
  const byCard = new Map();
  for (const s of all) if (s.card) (byCard.get(s.card) ?? byCard.set(s.card, []).get(s.card)).push(s);
  stage.querySelectorAll(".cb-card").forEach(el => {
    const list = byCard.get(el.dataset.id) ?? [];
    const host = el.querySelector(".cb-flip__front") ?? el;
    let box = host.querySelector(":scope > .cb-stamps");
    if (!list.length) { box?.remove(); return; }
    if (!box) { box = board.doc().createElement("div"); box.className = "cb-stamps"; host.append(box); }
    sync(box, list);
  });
  primed = true;
}

function capturePointer(ev) {
  if (!mode || ev.button !== 0) return false;
  if (ev.target.closest(".cb-stampbar")) return false;
  ev.preventDefault();
  if (mode === "erase") { eraseDrag(ev); return true; }
  const p = board.toStage(ev.clientX, ev.clientY);
  const cardEl = board.doc().elementsFromPoint(ev.clientX, ev.clientY).find(el => el.classList?.contains("cb-card") && !el.classList.contains("is-stowing"));
  const card = cardEl && board.item(cardEl.dataset.id);
  const rot = Math.round((Math.random() * 14 - 7) * 10) / 10;
  const base = { id: newId(), kind: "stamp", ...pick, rot, seed: Math.floor(Math.random() * 4), owner: game.user.id, createdAt: Date.now() };
  if (!STAMPS[pick.stamp]?.slot || !pick.text) delete base.text;
  if (card && !card.flipped) {
    const cx = parseFloat(cardEl.style.left), cy = parseFloat(cardEl.style.top);
    board.save({ ...base, card: card.id, x: Math.round(p.x - cx), y: Math.round(p.y - cy) });
  } else board.save({ ...base, x: Math.round(p.x), y: Math.round(p.y) });
  thump(ev);
  return true;
}

/** 지우개: 누른 채 문지르면 닿은 도장을 모두 지운다. 놓을 때 한 번에 지워서 Ctrl+Z 한 번으로 되돌린다 */
function eraseDrag(ev) {
  const w = board.win(), doc = board.doc();
  const gone = new Set();
  const hitAt = (x, y) => {
    for (const el of doc.elementsFromPoint(x, y)) {
      const st = el.closest?.(".cb-stamp[data-stamp]");
      if (st && !gone.has(st.dataset.stamp)) { gone.add(st.dataset.stamp); st.classList.add("is-erased"); }
    }
  };
  let lx = ev.clientX, ly = ev.clientY;
  hitAt(lx, ly);
  // 빠르게 문질러도 사이 도장을 놓치지 않게 지난 점과 이어서 본다
  const move = e => {
    const d = Math.hypot(e.clientX - lx, e.clientY - ly), n = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= n; i++) hitAt(lx + (e.clientX - lx) * i / n, ly + (e.clientY - ly) * i / n);
    lx = e.clientX; ly = e.clientY;
  };
  const up = () => {
    w.removeEventListener("pointermove", move);
    w.removeEventListener("pointerup", up);
    w.removeEventListener("pointercancel", up);
    if (gone.size) board.batch([...gone].map(id => ({ op: "remove", id })));
  };
  w.addEventListener("pointermove", move);
  w.addEventListener("pointerup", up);
  w.addEventListener("pointercancel", up);
}

/** 찍는 손맛: 보드가 살짝 울리고 툭 소리 */
function thump() {
  const cork = board.stage?.querySelector(".cb-cork");
  cork?.classList.remove("is-thud");
  void cork?.offsetWidth;
  cork?.classList.add("is-thud");
}

/* ───────── 도장 도구 줄 ───────── */

function moveGhost(ev) {
  if (!ghost) return;
  if (mode !== "stamp" || ev.target.closest?.(".cb-stampbar, .cb-toolbar")) { ghost.hidden = true; return; }
  const host = board.root?.querySelector(".crafter-board");
  const r = host.getBoundingClientRect();
  ghost.hidden = false;
  ghost.style.left = `${ev.clientX - r.left}px`;
  ghost.style.top = `${ev.clientY - r.top}px`;
}

function setMode(next) {
  if (next && !mode) board.toolOn("stamp");
  mode = next;
  const root = board.root;
  if (!root) return;
  root.classList.toggle("is-stamping", mode === "stamp");
  root.classList.toggle("is-unstamping", mode === "erase");
  root.querySelector("[data-stamp-toggle]")?.classList.toggle("is-on", !!mode);
  const host = root.querySelector(".crafter-board");
  let bar = root.querySelector(".cb-stampbar");
  if (!mode) {
    bar?.remove(); ghost?.remove(); ghost = null;
    host?.removeEventListener("pointermove", moveGhost);
    return;
  }
  if (!bar) {
    bar = board.doc().createElement("div");
    bar.className = "cb-stampbar";
    host.append(bar);
    bar.addEventListener("click", ev => {
      const b = ev.target.closest("button");
      if (!b) return;
      if (b.dataset.kind) { pick.stamp = b.dataset.kind; setMode("stamp"); }
      else if (b.dataset.color) { pick.color = b.dataset.color; setMode("stamp"); }
      else if (b.dataset.size) { pick.scale = Number(b.dataset.size); setMode("stamp"); }
      else if (b.hasAttribute("data-erase")) setMode(mode === "erase" ? "stamp" : "erase");
      else if (b.hasAttribute("data-done")) setMode(null);
    });
    bar.addEventListener("input", ev => {
      if (ev.target.matches("[data-custom-color]")) { pick.color = ev.target.value; ev.target.parentElement.style.setProperty("--swc", pick.color); refreshGhost(); bar.querySelectorAll("[data-color]").forEach(x => x.classList.remove("is-on")); }
      if (ev.target.matches("[data-text]")) {
        pick.text = ev.target.value;
        // 빈칸이 있는 도장(증거 등)이면 그 칸에, 아니면 '직접 쓰기' 도장으로
        if (!STAMPS[pick.stamp]?.slot) pick.stamp = "custom";
        refreshGhost();
        bar.querySelectorAll("[data-kind]").forEach(x => {
          x.classList.toggle("is-on", x.dataset.kind === pick.stamp);
          // 글자는 지금 고른 도장 미리보기에만 넣는다
          if (STAMPS[x.dataset.kind]?.slot) x.innerHTML = stampSVG({ stamp: x.dataset.kind, color: pick.color, text: x.dataset.kind === pick.stamp ? pick.text : "", seed: 0 }, "is-mini");
        });
      }
    });
    host.addEventListener("pointermove", moveGhost);
  }
  const custom = !STAMP_COLORS.includes(pick.color);
  bar.innerHTML = `<div class="cb-stampbar__kinds">${Object.entries(STAMPS).map(([k, d]) =>
      `<button type="button" data-kind="${k}" class="${pick.stamp === k && mode === "stamp" ? "is-on" : ""}" title="${esc(d.label)}">${stampSVG({ stamp: k, color: pick.color, text: k === pick.stamp ? pick.text : "", seed: 0 }, "is-mini")}</button>`).join("")}</div>
    <div class="cb-stampbar__row">
      <input type="text" data-text aria-label="도장 글자" maxlength="${pick.stamp === "evidence" ? 32 : 18}" placeholder="${esc(STAMPS[pick.stamp]?.slot ?? "직접 쓸 글자 (예: WANTED)")}" value="${esc(pick.text)}" title="빈칸이 있는 도장은 그 칸에, 나머지는 '직접 쓰기' 도장에 들어가요">
      ${STAMP_COLORS.map(c => `<button type="button" data-color="${c}" style="--sw:${c}" class="cb-stampbar__color ${!custom && pick.color === c ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}
      <label class="cb-stampbar__color is-custom ${custom ? "is-on" : ""}" title="잉크 색 직접 고르기" ${custom ? `style="--swc:${pick.color}"` : ""}><input type="color" data-custom-color value="${custom ? pick.color : "#b3261e"}"></label>
      <span class="cb-inkbar__sep"></span>
      ${[["작게", 0.7], ["보통", 1], ["크게", 1.4]].map(([l, k]) => `<button type="button" data-size="${k}" class="${pick.scale === k ? "is-on" : ""}">${l}</button>`).join("")}
      <span class="cb-inkbar__sep"></span>
      <button type="button" data-erase class="${mode === "erase" ? "is-on" : ""}" title="도장 지우기: 누르거나, 누른 채 문지르면 닿은 도장이 지워져요"><i class="fa-solid fa-eraser"></i></button>
      <button type="button" data-done class="is-primary"><i class="fa-solid fa-xmark"></i> 닫기</button>
    </div>`;
  if (!ghost) {
    ghost = board.doc().createElement("div");
    ghost.className = "cb-stamp-ghost";
    ghost.hidden = true;
    host.append(ghost);
  }
  refreshGhost();
}

function refreshGhost() {
  if (!ghost) return;
  const k = board.root?.querySelector(".cb-stage")?.style.transform.match(/scale\(([\d.]+)\)/)?.[1] ?? 1;
  ghost.innerHTML = stampSVG({ ...pick, seed: 0 });
  ghost.style.setProperty("--gk", k);
}

registerBoardPart({
  id: "stamp",
  toolOff: () => { if (mode) setMode(null); },
  render, capturePointer,
  toolbar: () => `<button type="button" data-stamp-toggle><i class="fa-solid fa-stamp"></i> 도장</button>`,
  onToolbar: b => { if (b.hasAttribute("data-stamp-toggle")) setMode(mode ? null : "stamp"); },
  onClose: () => { mode = null; ghost = null; }
});
