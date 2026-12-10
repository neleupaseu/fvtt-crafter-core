/**
 * Esc·바탕 더블클릭으로 닫히는 화면들(캐릭터 강조, 떠 있는 창, 핸드아웃, 지난 이야기, X카드).
 *  - Esc: 가장 최근에 열었거나 만진 것부터 하나씩 닫는다. 글을 쓰는 칸 안에서는 건드리지 않는다.
 *  - 바탕 더블클릭: 캔버스 빈 곳(토큰 위가 아닌 곳)이나 그 화면의 어두운 바탕을 두 번 누르면 같은 순서로 하나 닫는다.
 *  - 떠 있는 창은 '지금 쓰고 있는 창'(초점이 안에 있거나 마지막으로 누른 창)일 때만 Esc로 닫는다.
 *  - 닫으면 그 Esc는 여기서 끝낸다(Foundry 메인 메뉴가 같이 열리지 않게).
 *  - 수사 보드는 서랍·검색 등 자기 Esc가 많아서 여기서 다루지 않는다.
 */
const layers = new Set();   // { el, close, active?, focusOnly?, at }
let seq = 0, bound = false, lastTouched = null;

export function addDismiss({ el = null, close, active = null, focusOnly = false }) {
  bind();
  const entry = { el, close, active, focusOnly, at: ++seq };
  layers.add(entry);
  return {
    touch: () => { entry.at = ++seq; },
    remove: () => layers.delete(entry)
  };
}

const alive = e => e.active ? e.active() : !!e.el?.isConnected && !e.el.dataset.closed;
const editable = t => !!t?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true'], .ProseMirror");

function pick(ev, viaKey) {
  for (const e of [...layers]) if (!e.active && !e.el?.isConnected) layers.delete(e);
  const live = [...layers].filter(alive).filter(e => {
    if (!e.focusOnly) return true;
    if (!viaKey) return true;
    const a = e.el.ownerDocument.activeElement;
    return e.el.contains(a) || e.el === lastTouched;
  });
  return live.sort((a, b) => b.at - a.at)[0] ?? null;
}

function bind() {
  if (bound) return;
  bound = true;
  // 마지막으로 누른 창을 기억한다
  window.addEventListener("pointerdown", ev => {
    lastTouched = null;
    for (const e of layers) if (e.el?.contains?.(ev.target)) { lastTouched = e.el; e.at = ++seq; }
  }, true);
  window.addEventListener("keydown", ev => {
    if (ev.key !== "Escape" || ev.defaultPrevented || ev.isComposing) return;
    if (editable(ev.target) || ev.target?.closest?.(".crafter-board-window, .cb-modal, .crafter-modal, dialog[open]")) return;
    const top = pick(ev, true);
    if (!top) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    top.close();
  }, true);
  window.addEventListener("dblclick", ev => {
    const t = ev.target;
    const onCanvas = t?.id === "board" && !globalThis.canvas?.tokens?.hover;
    const onBackdrop = [...layers].some(e => e.el && t === e.el && !e.focusOnly);
    if (!onCanvas && !onBackdrop) return;
    const top = pick(ev, false);
    if (!top) return;
    ev.preventDefault();
    top.close();
  }, true);
}
