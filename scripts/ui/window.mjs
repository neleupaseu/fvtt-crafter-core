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

export function floatingWindow({ id, title, icon = "fa-solid fa-window-maximize", className = "", x, y, w = 520, h = 560,
  headerExtra = "", onClose, onMove }) {
  document.getElementById(id)?.remove();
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
      <button type="button" class="crafter-window__close" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
    </header><div class="crafter-window__body"></div>`;
  document.body.append(el);

  const report = () => {
    const r = el.getBoundingClientRect();
    onMove?.({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) });
  };
  const head = el.querySelector(".crafter-window__head");
  head.addEventListener("pointerdown", ev => {
    if (ev.target.closest("button, input, select, textarea")) return;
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
  const close = () => { el.remove(); onClose?.(); };
  el.querySelector(".crafter-window__close").addEventListener("click", close);
  return { el, body: el.querySelector(".crafter-window__body"), head, close };
}
