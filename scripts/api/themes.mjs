import { MODULE_ID } from "../constants.mjs";

/**
 * 디자인 토큰과 테마.
 * Crafter Core의 모든 화면(도크, 창, 카드, 패널)은 아래 토큰(--crafter-*)만 써서 그린다.
 * 테마는 토큰 값 묶음이고, 사용자가 테마 편집기에서 직접 만들고 내보내고 불러올 수 있다.
 *
 * @typedef {object} ThemeDefinition
 * @property {string} id
 * @property {string} label                  표시 이름 또는 i18n 키
 * @property {Record<string,string>} [vars]  토큰 key → 값 (예: { accent: "#c9a227" })
 * @property {string} [cssClass]             html에 추가할 클래스 (자체 CSS 파일과 함께 쓸 때)
 */

/** 편집기에 보여 줄 토큰 목록. type: color | px | percent | font */
export const TOKENS = [
  { group: "기본 색", key: "bg", label: "바탕", type: "color" },
  { group: "기본 색", key: "surface", label: "패널·카드", type: "color" },
  { group: "기본 색", key: "surface-2", label: "머리줄·입력칸", type: "color" },
  { group: "기본 색", key: "border", label: "테두리", type: "color" },
  { group: "기본 색", key: "text", label: "글자", type: "color" },
  { group: "기본 색", key: "text-muted", label: "흐린 글자", type: "color" },
  { group: "강조 색", key: "accent", label: "강조", type: "color" },
  { group: "강조 색", key: "accent-text", label: "강조 위 글자", type: "color" },
  { group: "상태 색", key: "danger", label: "위험 (X카드·실패)", type: "color" },
  { group: "상태 색", key: "success", label: "좋음 (쉬는시간·성공)", type: "color" },
  { group: "상태 색", key: "info", label: "알림 (자리비움)", type: "color" },
  { group: "상태 색", key: "warn", label: "주의 (지연)", type: "color" },
  { group: "상태 색", key: "gold", label: "연출 (지난 이야기·보상)", type: "color" },
  { group: "채팅", key: "chat-bg", label: "채팅 바탕", type: "color" },
  { group: "채팅", key: "chat-bar", label: "채팅 탭 줄", type: "color" },
  { group: "채팅", key: "chat-field", label: "채팅 입력칸", type: "color" },
  { group: "채팅", key: "chat-line", label: "채팅 구분선", type: "color" },
  { group: "모양", key: "radius", label: "모서리 둥글기", type: "px", min: 0, max: 20 },
  { group: "모양", key: "shadow-alpha", label: "그림자 진하기", type: "percent", min: 0, max: 80 },
  { group: "모양", key: "ui-scale", label: "Crafter 화면 크기", type: "percent", min: 80, max: 140 },
  { group: "글꼴", key: "font", label: "본문 글꼴", type: "font" },
  { group: "글꼴", key: "font-display", label: "연출 글꼴 (제목·크레딧·이름표)", type: "font" }
];

export const FONTS = {
  "\"Noto Sans KR\", sans-serif": "Noto Sans KR (고딕)",
  "\"Noto Serif KR\", serif": "Noto Serif KR (명조)",
  "\"Nanum Pen Script\", cursive": "나눔손글씨 펜",
  "system-ui, sans-serif": "시스템 기본",
  "\"Signika\", sans-serif": "Signika (Foundry 기본)"
};

const DARK = {
  bg: "#15171c", surface: "#1d2027", "surface-2": "#262a33", border: "#343945",
  text: "#e7e9ee", "text-muted": "#9aa2b1", accent: "#7aa2f7", "accent-text": "#0e1014",
  danger: "#e5484d", success: "#3fb68b", info: "#6e8efb", warn: "#e5b931", gold: "#d4a65a",
  // 채팅은 코코포리아처럼 푸른기 없는 회색
  "chat-bg": "#282828", "chat-bar": "#212121", "chat-field": "#202020", "chat-line": "#393939",
  radius: "8px", "shadow-alpha": "40%", "ui-scale": "100%",
  font: "\"Noto Sans KR\", sans-serif", "font-display": "\"Noto Serif KR\", serif"
};

const themes = new Map();
let appliedClass = null;
let appliedVars = [];
let currentId = null;

export function registerTheme(def) {
  if (!def?.id) throw new Error("crafter-core | registerTheme: id가 필요합니다.");
  themes.set(def.id, Object.freeze({ vars: {}, ...def }));
}
export function unregisterTheme(id) { themes.delete(id); }
export function getTheme(id) { return themes.get(id); }
export function listThemes() { return [...themes.values()]; }
export const defaultTokens = () => ({ ...DARK });
export const currentThemeId = () => currentId;

/** "auto"면 활성 룰셋이 지정한 테마, 없으면 기본 테마 */
export function resolveThemeId(choice, activeRuleset) {
  if (choice !== "auto") return choice;
  return activeRuleset?.theme ?? "crafter-dark";
}

/** 테마의 전체 토큰 값 (빠진 값은 기본 다크로 채움) */
export function themeTokens(themeId) {
  const t = themes.get(themeId);
  return { ...DARK, ...(t?.base ? themes.get(t.base)?.vars : {}), ...(t?.vars ?? {}) };
}

/**
 * 테마 적용. tokens를 넘기면 그 값으로 미리보기(편집기용).
 * none이어도 Crafter 화면은 기본 토큰으로 그려지고, Foundry 화면 꾸미기만 꺼진다.
 */
export function applyTheme(themeId, { tokens } = {}) {
  const root = document.documentElement;
  if (appliedClass) root.classList.remove(appliedClass);
  for (const v of appliedVars) root.style.removeProperty(v);
  appliedClass = null;
  appliedVars = [];
  currentId = themeId;

  const theme = themes.get(themeId);
  root.classList.toggle("crafter-themed", !!theme && themeId !== "none");
  if ((!theme || themeId === "none") && !tokens) return;

  if (theme) {
    appliedClass = theme.cssClass ?? `crafter-theme-${theme.id}`;
    root.classList.add(appliedClass);
  }
  for (const [key, value] of Object.entries(tokens ?? themeTokens(themeId))) {
    if (value == null || value === "") continue;
    const prop = `--crafter-${key}`;
    root.style.setProperty(prop, String(value));
    appliedVars.push(prop);
  }
}

/** 코어 기본 테마들 */
export function registerBuiltinThemes() {
  registerTheme({ id: "none", label: "CRAFTER.Theme.None" });
  registerTheme({ id: "crafter-dark", label: "CRAFTER.Theme.Dark", vars: { ...DARK } });
  registerTheme({
    id: "crafter-light", label: "CRAFTER.Theme.Light",
    vars: { ...DARK, bg: "#f3f4f6", surface: "#ffffff", "surface-2": "#eceef2", border: "#d6dae1",
      text: "#1c2028", "text-muted": "#5b6472", accent: "#3a64d8", "accent-text": "#ffffff",
      danger: "#d23c41", success: "#24935f", info: "#4a68e0", warn: "#c08a00", gold: "#a8741f", "shadow-alpha": "14%",
      "chat-bg": "#ffffff", "chat-bar": "#f3f4f6", "chat-field": "#f7f8fa", "chat-line": "#e3e6eb" }
  });
  registerTheme({
    id: "crafter-sepia", label: "양피지 (고전 탐사)",
    vars: { ...DARK, bg: "#1b1713", surface: "#25201a", "surface-2": "#2f2820", border: "#4a3f31",
      text: "#ece2cf", "text-muted": "#b3a48a", accent: "#c9a25a", "accent-text": "#1b1408",
      danger: "#c8524a", success: "#7fa36a", info: "#8ea0c8", warn: "#d3a34a", gold: "#d9b26a",
      radius: "4px", "font-display": "\"Noto Serif KR\", serif",
      "chat-bg": "#25201a", "chat-bar": "#1b1713", "chat-field": "#1f1a15", "chat-line": "#3a3127" }
  });
  registerTheme({
    id: "crafter-midnight", label: "미드나잇 (현대 요원)",
    vars: { ...DARK, bg: "#0d1117", surface: "#131a24", "surface-2": "#1a2330", border: "#253246",
      text: "#e3ebf5", "text-muted": "#8a9bb3", accent: "#e8434f", "accent-text": "#ffffff",
      danger: "#ff5c69", success: "#38c793", info: "#4ea1ff", warn: "#f2b84b", gold: "#f2c14e",
      radius: "2px", "font-display": "\"Noto Sans KR\", sans-serif",
      "chat-bg": "#131a24", "chat-bar": "#0d1117", "chat-field": "#0f151d", "chat-line": "#202a38" }
  });
}

export function themeSettingChoices() {
  const choices = { auto: "CRAFTER.Theme.Auto" };
  for (const t of themes.values()) choices[t.id] = t.label;
  return choices;
}

/* ═══════════════ 사용자 테마 (내 것: 브라우저, 공유: 월드) ═══════════════ */
export const MY_THEMES = "myThemes";
export const THEMES_CHANGED = "crafterCore.themesChanged";
let customIds = new Set();

export function registerThemeSettings() {
  game.settings.register(MODULE_ID, MY_THEMES, { scope: "client", config: false, type: Object, default: {},
    onChange: () => syncCustomThemes() });
}

/** 저장된 사용자 테마를 테마 목록에 다시 올린다 (공유 테마는 world-store 'themes') */
let lastShared = [];
export function syncCustomThemes(shared) {
  // 내 테마만 바뀌어 다시 부를 때(shared 없음)는 지난번 공유 테마 목록을 그대로 쓴다
  if (Array.isArray(shared)) lastShared = shared;
  shared = lastShared;
  for (const id of customIds) themes.delete(id);
  customIds = new Set();
  const mine = Object.values(game.settings.get(MODULE_ID, MY_THEMES) ?? {});
  for (const t of shared) addCustom(t, "shared", "🌐 ");
  for (const t of mine) addCustom(t, "mine", "★ ");
  Hooks.callAll(THEMES_CHANGED);
}
function addCustom(t, owner, prefix) {
  if (!t?.id) return;
  registerTheme({ id: t.id, label: `${prefix}${t.label}`, vars: t.vars, owner, raw: t });
  customIds.add(t.id);
}
