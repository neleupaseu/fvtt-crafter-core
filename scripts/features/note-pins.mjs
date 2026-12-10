import { PIN_STYLES, PIN_COLORS, pinSVG, colorName } from "../ui/string-art.mjs";

/**
 * 압정 모양·색 고르기 (수사 보드 메뉴에서 쓴다).
 * 압정과 실은 공유 수사 보드에서만 쓴다. 메인 화면 메모에는 압정이 없다.
 */
const swatches = (list, cur, attr) => `<div class="crafter-note-menu__colors">${list.map(c =>
  `<button type="button" ${attr}="${c}" style="--sw:${c}" class="${cur === c ? "is-on" : ""}" aria-label="${colorName(c)}" title="${colorName(c)}"></button>`).join("")}</div>`;

export const pinStylePicker = (cur, color) => `<div class="crafter-note-menu__pins">${Object.entries(PIN_STYLES).map(([k, label]) =>
  `<button type="button" data-pinstyle="${k}" class="${cur === k ? "is-on" : ""}" style="--pin:${color}" title="${label}" aria-label="${label}">${pinSVG(k)}</button>`).join("")}</div>`;
export const pinColorPicker = cur => swatches(PIN_COLORS, cur, "data-pin");
