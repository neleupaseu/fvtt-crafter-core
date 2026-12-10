/**
 * Crafter 설명 상자: 마우스를 올리면 뜨는 기본 title 말풍선 대신, Crafter 테마 토큰으로 그린 상자를 띄운다.
 * installTips(root) 한 번이면 root 안의 [title] 요소 모두에 적용된다(나중에 생긴 요소 포함).
 * title은 data-crafter-tip으로 옮겨 브라우저 기본 말풍선이 겹쳐 뜨지 않게 한다. aria-label이 없으면 그 글을 이름으로 남긴다.
 */
const DELAY = 380;

export function installTips(root) {
  if (!root || root._crafterTips) return;
  const doc = root.ownerDocument, win = doc.defaultView;
  let tip = null, timer = 0, cur = null;
  const box = () => {
    if (tip?.isConnected) return tip;
    tip = doc.createElement("div");
    tip.className = "crafter-tip";
    tip.setAttribute("role", "tooltip");
    doc.body.append(tip);
    return tip;
  };
  const hide = () => { clearTimeout(timer); cur = null; tip?.classList.remove("is-shown"); };
  const show = el => {
    const text = el.dataset.crafterTip;
    if (!text || !el.isConnected) return;
    const t = box();
    t.textContent = text;
    t.classList.add("is-shown");
    const r = el.getBoundingClientRect(), tr = t.getBoundingClientRect();
    const vw = win.innerWidth, vh = win.innerHeight;
    let x = r.left + r.width / 2 - tr.width / 2, y = r.bottom + 8;
    if (y + tr.height > vh - 6) y = r.top - tr.height - 8;
    x = Math.max(6, Math.min(vw - tr.width - 6, x));
    t.style.left = `${Math.round(x)}px`;
    t.style.top = `${Math.round(Math.max(6, y))}px`;
  };
  const over = ev => {
    const el = ev.target.closest?.("[title], [data-crafter-tip]");
    if (!el || !root.contains(el)) { if (cur && !cur.contains(ev.target)) hide(); return; }
    if (el.hasAttribute("title")) {
      const text = el.getAttribute("title");
      el.removeAttribute("title");
      if (!text) return;
      el.dataset.crafterTip = text;
      if (!el.hasAttribute("aria-label") && !el.textContent.trim()) el.setAttribute("aria-label", text);
    }
    if (el === cur) return;
    hide();
    cur = el;
    timer = setTimeout(() => show(el), DELAY);
  };
  root.addEventListener("pointerover", over);
  root.addEventListener("pointerleave", hide);
  root.addEventListener("pointerdown", hide, true);
  root.addEventListener("wheel", hide, { passive: true });
  root.addEventListener("keydown", hide, true);
  root._crafterTips = () => {
    root.removeEventListener("pointerover", over);
    root.removeEventListener("pointerleave", hide);
    root.removeEventListener("pointerdown", hide, true);
    root.removeEventListener("wheel", hide);
    root.removeEventListener("keydown", hide, true);
    hide(); tip?.remove();
  };
}

export const removeTips = root => root?._crafterTips?.();
