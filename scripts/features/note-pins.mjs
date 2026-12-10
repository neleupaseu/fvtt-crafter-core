import { PIN_STYLES, PIN_COLORS, pinSVG } from "../ui/string-art.mjs";

export { PIN_COLORS, PIN_STYLES };

/**
 * 메인 화면 메모의 압정 (꾸밈용). 누르면 모양·색을 고른다.
 * 메모 사이를 실로 잇는 일은 공유 수사 보드에서만 한다.
 */

/** 메모 창에 압정을 단다 */
export function attachPin(el, color, { style = "pushpin", onColor, onStyle } = {}) {
  el.querySelector(":scope > .crafter-pin")?.remove();
  const pin = el.ownerDocument.createElement("button");
  pin.type = "button";
  pin.className = "crafter-pin";
  pin.setAttribute("aria-label", "압정 모양·색 바꾸기");
  pin.dataset.tooltip = "누르면 압정 모양·색";
  el.append(pin);
  setPin(pin, { style, color: color || PIN_COLORS[0] });
  pin.addEventListener("click", ev => { ev.stopPropagation(); pinMenu(pin, onColor, onStyle); });
}

function setPin(pin, { style, color }) {
  if (style && PIN_STYLES[style]) { pin.dataset.style = style; pin.innerHTML = pinSVG(style); }
  else if (!pin.dataset.style) { pin.dataset.style = "pushpin"; pin.innerHTML = pinSVG("pushpin"); }
  if (color) pin.style.setProperty("--pin", color);
}

const swatches = (list, cur, attr) => `<div class="crafter-note-menu__colors">${list.map(c =>
  `<button type="button" ${attr}="${c}" style="--sw:${c}" class="${cur === c ? "is-on" : ""}" aria-label="${c}"></button>`).join("")}</div>`;

/** 압정 모양 고르기 (수사 보드도 쓴다) */
export const pinStylePicker = (cur, color) => `<div class="crafter-note-menu__pins">${Object.entries(PIN_STYLES).map(([k, label]) =>
  `<button type="button" data-pinstyle="${k}" class="${cur === k ? "is-on" : ""}" style="--pin:${color}" title="${label}" aria-label="${label}">${pinSVG(k)}</button>`).join("")}</div>`;
export const pinColorPicker = cur => swatches(PIN_COLORS, cur, "data-pin");

function pinMenu(pin, onColor, onStyle) {
  const doc = pin.ownerDocument;
  const view = doc.defaultView ?? window;
  doc.querySelector(".crafter-note-menu")?.remove();
  const cur = pin.style.getPropertyValue("--pin").trim();
  const m = doc.createElement("div");
  m.className = "crafter-note-menu";
  m.innerHTML = `<div class="crafter-note-menu__label">압정 모양</div>${pinStylePicker(pin.dataset.style, cur)}
    <div class="crafter-note-menu__label">색</div>${pinColorPicker(cur)}`;
  doc.body.append(m);
  const r = pin.getBoundingClientRect();
  m.style.left = `${Math.min(view.innerWidth - 220, Math.max(4, r.left - 90))}px`;
  m.style.top = `${Math.min(view.innerHeight - 160, r.bottom + 6)}px`;
  const close = () => { m.remove(); doc.removeEventListener("mousedown", outside, true); };
  const outside = ev => { if (!ev.target.closest(".crafter-note-menu")) close(); };
  setTimeout(() => doc.addEventListener("mousedown", outside, true), 0);
  m.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.pin) { setPin(pin, { color: b.dataset.pin }); onColor?.(b.dataset.pin); }
    else if (b.dataset.pinstyle) { setPin(pin, { style: b.dataset.pinstyle }); onStyle?.(b.dataset.pinstyle); }
    close();
  });
}
