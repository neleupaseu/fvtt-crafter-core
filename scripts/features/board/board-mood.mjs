import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board } from "./board.mjs";
import { artMode, applyArt } from "./board-decor.mjs";
import { setFeatureOption } from "../registry.mjs";

/**
 * 분위기 테마: 벽·나무·금속·종이·조명 색과 벽 무늬를 한 번에 바꾼다.
 * 프리셋을 고르면 어울리는 보드 재질도 함께 바뀐다. '직접 꾸미기'로 프리셋을 바탕 삼아 색을 고친다.
 * 설정은 board-config의 mood(프리셋 id)와 moodCustom(고친 색)에 있다. 값은 --crafter-board-* 토큰으로 들어간다.
 */

const KEYS = { wall: "벽", floor: "바닥·아래 어둠", frame: "보드 틀", cork: "코르크", wood: "책상 나무", metal: "서류함 금속", paper: "종이", ink: "글씨" };

export const MOODS = {
  noir: { label: "느와르 사무실 (기본)", icon: "fa-solid fa-hat-cowboy", surface: "cork", light: "transparent", vignette: 0.28, colors: {} },
  modern: { label: "현대 수사실", icon: "fa-solid fa-building-shield", surface: "whiteboard", light: "rgb(170 205 255 / 9%)", vignette: 0.16,
    colors: { wall: "#4C555D", floor: "#181B1F", frame: "#8D949B", cork: "#B48E66", wood: "#5E6368", metal: "#6F7A82", paper: "#F7F7F4", ink: "#1C2228" } },
  twenties: { label: "1920년대", icon: "fa-solid fa-champagne-glasses", surface: "cork", light: "rgb(255 185 100 / 13%)", vignette: 0.42,
    colors: { wall: "#4A2B28", floor: "#1B110D", frame: "#6B3F1D", cork: "#A97B4C", wood: "#5B3216", metal: "#8C7A46", paper: "#EFE2C2", ink: "#2E2116" } },
  dig: { label: "고고학 발굴 캠프", icon: "fa-solid fa-trowel", surface: "felt", light: "rgb(255 200 120 / 11%)", vignette: 0.34,
    colors: { wall: "#7A6A4E", floor: "#261E15", frame: "#8A6A42", cork: "#B89466", wood: "#7B5A36", metal: "#6E6A54", paper: "#EADCB6", ink: "#3A2A18" } },
  occult: { label: "심야 오컬트", icon: "fa-solid fa-book-skull", surface: "chalk", light: "rgb(120 255 190 / 5%)", vignette: 0.58,
    colors: { wall: "#1E2925", floor: "#0B0F0D", frame: "#2E2620", cork: "#7E6446", wood: "#3A2C22", metal: "#3E4943", paper: "#D8D0BA", ink: "#1A1612" } },
  simple: { label: "모던 심플", icon: "fa-solid fa-square", surface: "whiteboard", light: "transparent", vignette: 0,
    colors: { wall: "#E6E9EC", floor: "#CDD2D8", frame: "#C2C8CE", cork: "#D9C9AE", wood: "#B7BDC3", metal: "#A9B1B9", paper: "#FFFFFF", ink: "#202326" } }
};
const LIGHTS = { "transparent": "없음", "rgb(255 185 100 / 13%)": "따뜻한 백열등", "rgb(170 205 255 / 9%)": "차가운 형광등", "rgb(120 255 190 / 5%)": "초록 촛불", "rgb(255 90 70 / 9%)": "붉은 경고등" };
const VIGNETTES = { "0": "없음", "0.18": "약하게", "0.32": "보통", "0.5": "강하게", "0.7": "아주 어둡게" };

const config = () => board.config();
const saveConfig = patch => board.saveConfig(patch);
const moodId = () => MOODS[config().mood] ? config().mood : "noir";

/** 지금 분위기의 최종 값(프리셋 + 직접 고친 값) */
function current() {
  const m = MOODS[moodId()];
  const c = config().moodCustom ?? {};
  return { colors: { ...m.colors, ...(c.colors ?? {}) }, light: c.light ?? m.light, vignette: c.vignette ?? m.vignette };
}

function render() {
  const root = board.root;
  if (!root) return;
  const id = moodId();
  const cur = current();
  const key = JSON.stringify([id, cur]);
  if (root.dataset.moodKey === key) return;
  root.dataset.moodKey = key;
  root.dataset.mood = id;
  for (const k of Object.keys(KEYS)) {
    if (cur.colors[k]) root.style.setProperty(`--crafter-board-${k}`, cur.colors[k]);
    else root.style.removeProperty(`--crafter-board-${k}`);
  }
  root.style.setProperty("--cb-light", cur.light);
  root.style.setProperty("--cb-vignette", String(cur.vignette));
}

function moodMenu(btn) {
  const r = btn.getBoundingClientRect();
  const id = moodId();
  const chip = m => ["wall", "frame", "wood", "paper"].map(k => `<i style="background:${m.colors[k] ?? `var(--crafter-board-${k})`}"></i>`).join("");
  const { m, close } = board.menu(`<div class="crafter-note-menu__label">분위기 · 고르면 어울리는 보드 재질로 바뀌어요</div>
    ${Object.entries(MOODS).map(([k, md]) => `<button type="button" data-mood="${k}" class="${k === id ? "is-on" : ""}"><i class="${md.icon}"></i> ${md.label}<span class="cb-moodchip">${chip(md)}</span></button>`).join("")}
    <div class="crafter-note-menu__label">직접 꾸미기</div>
    <button type="button" data-mood-edit><i class="fa-solid fa-sliders"></i> 색·조명 고치기</button>
    ${config().moodCustom ? `<button type="button" data-mood-reset><i class="fa-solid fa-rotate-left"></i> 고친 색 되돌리기</button>` : ""}
    ${game.user.isGM ? `<div class="crafter-note-menu__label">그림 모드 · 모두에게 같이 적용돼요</div>
    <button type="button" data-art-mode="art" class="${artMode() === "art" ? "is-on" : ""}"><i class="fa-solid fa-image"></i> 그림 에셋 (만화풍 일러스트)</button>
    <button type="button" data-art-mode="vector" class="${artMode() === "vector" ? "is-on" : ""}"><i class="fa-solid fa-bezier-curve"></i> 벡터 (깔끔한 기본 그림)</button>` : ""}`, r.left, r.bottom + 6);
  m.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    close();
    if (b.dataset.mood) saveConfig({ mood: b.dataset.mood, moodCustom: null, surface: MOODS[b.dataset.mood].surface });
    else if (b.hasAttribute("data-mood-edit")) editMood();
    else if (b.hasAttribute("data-mood-reset")) saveConfig({ moodCustom: null });
    else if (b.dataset.artMode) setFeatureOption("board", "art", b.dataset.artMode).then(() => applyArt());
  });
}

async function editMood() {
  const root = board.root;
  const cur = current();
  // 지금 화면에 쓰이는 값(프리셋에 없는 기본값 포함)을 읽어 시작값으로 쓴다
  const live = k => cur.colors[k] || toHex(getComputedStyle(root).getPropertyValue(`--crafter-board-${k}`).trim());
  const presetColors = k => [...new Set(Object.values(MOODS).map(m => m.colors[k]).filter(Boolean))].slice(0, 6);
  const v = await board.modal({ title: "분위기 직접 꾸미기", icon: "fa-solid fa-sliders", className: "cb-moodedit", fields: [
    ...Object.entries(KEYS).map(([k, label]) => ({ name: k, label, type: "color", choices: presetColors(k), value: live(k) })),
    { name: "light", label: "조명", type: "select", choices: LIGHTS, value: LIGHTS[cur.light] ? cur.light : "transparent" },
    { name: "vignette", label: "가장자리 어둠", type: "select", choices: VIGNETTES, value: nearest(cur.vignette) }
  ], extra: `<p class="cb-modal__hint">'${esc(MOODS[moodId()].label)}'을 바탕으로 고쳐요. 색을 비우면 바탕 분위기 색을 써요.</p>` });
  if (!v) return;
  const colors = {};
  for (const k of Object.keys(KEYS)) if (v[k]) colors[k] = v[k];
  saveConfig({ moodCustom: { colors, light: v.light, vignette: Number(v.vignette) } });
}

const nearest = x => Object.keys(VIGNETTES).reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a);
function toHex(c) {
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const m = c.match(/\d+/g);
  return m && m.length >= 3 ? `#${m.slice(0, 3).map(n => Number(n).toString(16).padStart(2, "0")).join("")}` : "";
}

registerBoardPart({
  id: "mood",
  render,
  toolbar: () => `<button type="button" data-mood-menu><i class="fa-solid fa-wand-magic-sparkles"></i> 분위기</button>`,
  onToolbar: b => { if (b.hasAttribute("data-mood-menu")) moodMenu(b); }
});
