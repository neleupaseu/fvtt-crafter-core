import { addDismiss } from "./dismiss.mjs";
import { esc } from "./overlay.mjs";

/**
 * 가벼운 떠 있는 창: 머리줄로 이동, 오른쪽 아래로 크기 조절, 누르면 맨 앞으로.
 * 위치·크기가 바뀌면 onMove({x,y,w,h})로 알려 준다(메모장 저장용).
 */
/* ───────── 창 겹침 순서 ─────────
 * 떠 있는 창은 Foundry 창과 같은 층(100번대부터)을 함께 쓴다. 누른 창이 Foundry 창까지 포함해 맨 앞으로 오고,
 * Foundry의 다음 창도 우리 창 위에 열리도록 Foundry 카운터를 함께 올린다.
 * 입력 창·알림·전체 화면 연출은 CSS에서 이보다 훨씬 높은 층(9000번대)을 쓰므로 창 뒤로 숨지 않는다. */
let z = 100;
const WINDOW_CEIL = 8000;
const foundryApp = () => foundry?.applications?.api?.ApplicationV2;

/** 창을 맨 앞으로 */
export function bringToFront(el) {
  const App = foundryApp();
  const theirs = Number(App?._maxZ) || 0;
  z = Math.max(z, theirs) + 1;
  if (z > WINDOW_CEIL) {
    // 너무 커지면 우리 창들만 순서를 지킨 채 100번대로 다시 매긴다
    const mine = [...document.querySelectorAll(".crafter-window, .crafter-handout")]
      .sort((a, b) => (Number(a.style.zIndex) || 0) - (Number(b.style.zIndex) || 0));
    z = 100;
    for (const w of mine) w.style.zIndex = String(++z);
    z++;
  }
  el.style.zIndex = String(z);
  if (App && typeof App._maxZ === "number" && App._maxZ < z) {
    try { App._maxZ = z; } catch { /* 읽기 전용이면 그냥 둔다 */ }
  }
}

/* ───────── 창 밖으로 꺼내기 ─────────
 * v14는 Foundry가 별도 브라우저 창(스타일이 갖춰진)을 열어 준다(foundry.applications.detached).
 * 그보다 오래된 버전은 빈 창을 열고 스타일시트를 복사한다. 창 요소를 그대로 옮기므로 이벤트는 유지된다.
 * 바깥 창을 닫으면 원래 화면으로 돌아온다. */
const detached = new Map();   // id → { win, el }

/** 본 화면과 꺼낸 창들을 모두 뒤져 id로 찾는다 */
export function byId(id) {
  return document.getElementById(id) ?? [...detached.values()].map(d => d.win.document.getElementById(id)).find(Boolean) ?? null;
}
/** 본 화면과 꺼낸 창들에서 모두 찾는다 */
export function allOf(selector) {
  return [...document.querySelectorAll(selector), ...[...detached.values()].flatMap(d => [...d.win.document.querySelectorAll(selector)])];
}
export const isDetached = el => !!el && el.ownerDocument !== document;

function copyLook(win) {
  const html = win.document.documentElement;
  html.className = document.documentElement.className;
  html.style.cssText = document.documentElement.style.cssText;   // 테마 토큰
  html.lang = document.documentElement.lang || "ko";
}

async function openHost(el, title) {
  const r = el.getBoundingClientRect();
  const position = { left: Math.round(window.screenX + r.left), top: Math.round(window.screenY + r.top + 40), width: Math.round(r.width), height: Math.round(r.height) };
  const api = foundry?.applications?.detached;
  if (api?.openWindow) return api.openWindow({ id: `crafter-${el.id}`, position });
  const win = window.open("", `crafter-${el.id}`, `popup=yes,width=${position.width},height=${position.height},left=${position.left},top=${position.top}`);
  if (!win) return null;
  win.document.title = title;
  for (const node of document.querySelectorAll('link[rel="stylesheet"], style')) win.document.head.append(win.document.importNode(node, true));
  return win;
}

export async function detachWindow(el, title = "") {
  if (!el || isDetached(el)) return;
  let win = null;
  try { win = await openHost(el, title); } catch (err) { console.warn("crafter-core | 창 꺼내기 실패", err); }
  if (!win) return ui.notifications?.warn("브라우저가 새 창을 막았어요. 이 사이트의 팝업을 허용해 주세요.");
  copyLook(win);
  try { win.document.title = title || el.querySelector(".crafter-window__head h3")?.textContent || "Crafter"; } catch { /* */ }
  const saved = { left: el.style.left, top: el.style.top, width: el.style.width, height: el.style.height };
  el.classList.add("is-detached");
  const api = foundry?.applications?.detached;
  if (api?.adoptNodes) api.adoptNodes(win.document.body, el);
  else win.document.body.append(win.document.adoptNode(el));
  win.document.body.classList.add("crafter-detached-host");
  detached.set(el.id, { win, el });
  const back = () => {
    if (!detached.has(el.id)) return;
    detached.delete(el.id);
    if (el.dataset.closed) return;
    el.classList.remove("is-detached");
    Object.assign(el.style, saved);
    document.body.append(document.adoptNode(el));
    bringToFront(el);
  };
  win.addEventListener("pagehide", back);
  win.addEventListener("beforeunload", back);
  el._crafterReattach = () => { back(); try { win.close(); } catch { /* */ } };
}

export function floatingWindow({ id, title, icon = "fa-solid fa-window-maximize", className = "", x, y, w = 520, h = 560,
  headerExtra = "", onClose, onMove, detachable = true }) {
  byId(id)?.remove();
  const el = document.createElement("section");
  el.id = id;
  el.className = `crafter-window ${className}`;
  el.setAttribute("role", "dialog");
  el.style.width = `${w}px`;
  el.style.height = `${h}px`;
  el.style.left = `${x ?? Math.max(20, (window.innerWidth - w) / 2)}px`;
  el.style.top = `${y ?? Math.max(20, (window.innerHeight - h) / 3)}px`;
  bringToFront(el);
  el.innerHTML = `<header class="crafter-window__head">
      <i class="${icon}"></i><h3>${esc(title)}</h3>${headerExtra}
      ${detachable ? `<button type="button" class="crafter-window__detach" aria-label="창 밖으로 꺼내기" data-tooltip="창 밖으로 꺼내기 / 되돌리기"><i class="fa-solid fa-arrow-up-right-from-square"></i></button>` : ""}
      <button type="button" class="crafter-window__close" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
    </header><div class="crafter-window__body"></div>`;
  document.body.append(el);

  const report = () => {
    // 닫히는 순간(화면에서 빠지면 크기가 0) 재면 다음에 아주 작게 열린다 — 그때는 저장하지 않는다
    if (!el.isConnected || el.dataset.closed) return;
    const r = el.getBoundingClientRect();
    if (r.width < 120 || r.height < 80) return;
    onMove?.({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  };
  const head = el.querySelector(".crafter-window__head");
  head.addEventListener("pointerdown", ev => {
    if (ev.target.closest("button, input, select, textarea") || isDetached(el)) return;
    const r = el.getBoundingClientRect();
    const dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    const move = e => {
      el.style.left = `${Math.min(window.innerWidth - 60, Math.max(-r.width + 80, e.clientX - dx))}px`;
      el.style.top = `${Math.min(window.innerHeight - 30, Math.max(0, e.clientY - dy))}px`;
    };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); report(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
  el.addEventListener("pointerdown", () => bringToFront(el));
  if ("ResizeObserver" in window) {
    let t;
    new ResizeObserver(() => { clearTimeout(t); t = setTimeout(report, 400); }).observe(el);
  }
  const close = () => {
    el.dataset.closed = "1";
    const host = isDetached(el) ? el.ownerDocument.defaultView : null;
    detached.delete(el.id);
    el.remove();
    try { host?.close(); } catch { /* */ }
    onClose?.();
  };
  el.querySelector(".crafter-window__close").addEventListener("click", close);
  // Esc(이 창을 쓰는 중일 때)·바탕 더블클릭으로 닫기. 수사 보드는 자기 Esc가 있어 뺀다
  if (!el.classList.contains("crafter-board-window")) {
    const d = addDismiss({ el, close, focusOnly: true });
    el.addEventListener("pointerdown", d.touch);
  }
  el.querySelector(".crafter-window__detach")?.addEventListener("click", () => {
    if (isDetached(el)) el._crafterReattach?.();
    else detachWindow(el, title);
  });
  return { el, body: el.querySelector(".crafter-window__body"), head, close };
}
