import { MODULE_ID } from "../constants.mjs";

/**
 * @typedef {object} ThemeDefinition
 * @property {string} id                     고유 id (예: "coc-sepia")
 * @property {string} label                  표시 이름 또는 i18n 키
 * @property {Record<string,string>} [vars]  --crafter-* CSS 변수 값 (예: { accent: "#c9a227" })
 * @property {string} [cssClass]             html에 추가할 클래스 (자체 CSS 파일과 함께 쓸 때)
 */

const themes = new Map();
let appliedClass = null;
let appliedVars = [];

export function registerTheme(def) {
  if (!def?.id) throw new Error("crafter-core | registerTheme: id가 필요합니다.");
  themes.set(def.id, Object.freeze({ vars: {}, ...def }));
}

export function listThemes() {
  return [...themes.values()];
}

/** "auto"면 활성 룰셋이 지정한 테마, 없으면 기본 테마 */
export function resolveThemeId(choice, activeRuleset) {
  if (choice !== "auto") return choice;
  return activeRuleset?.theme ?? "crafter-dark";
}

export function applyTheme(themeId) {
  const root = document.documentElement;
  if (appliedClass) root.classList.remove(appliedClass);
  for (const v of appliedVars) root.style.removeProperty(v);
  appliedClass = null;
  appliedVars = [];

  const theme = themes.get(themeId);
  root.classList.toggle("crafter-themed", !!theme && themeId !== "none");
  if (!theme || themeId === "none") return;

  appliedClass = theme.cssClass ?? `crafter-theme-${theme.id}`;
  root.classList.add(appliedClass);
  for (const [key, value] of Object.entries(theme.vars)) {
    const prop = `--crafter-${key}`;
    root.style.setProperty(prop, value);
    appliedVars.push(prop);
  }
}

/** 코어 기본 테마들 */
export function registerBuiltinThemes() {
  registerTheme({ id: "none", label: "CRAFTER.Theme.None" });
  registerTheme({
    id: "crafter-dark",
    label: "CRAFTER.Theme.Dark",
    vars: {
      bg: "#16181d", surface: "#1f232b", "surface-2": "#272c36",
      border: "#343a46", text: "#e6e8ec", "text-muted": "#9aa3b2",
      accent: "#7aa2f7", "accent-text": "#0f1115", radius: "8px", shadow: "0 6px 24px rgb(0 0 0 / 35%)"
    }
  });
  registerTheme({
    id: "crafter-light",
    label: "CRAFTER.Theme.Light",
    vars: {
      bg: "#f4f5f7", surface: "#ffffff", "surface-2": "#eef0f3",
      border: "#d7dbe2", text: "#1d2129", "text-muted": "#5c6573",
      accent: "#3a64d8", "accent-text": "#ffffff", radius: "8px", shadow: "0 6px 24px rgb(0 0 0 / 12%)"
    }
  });
}

export function themeSettingChoices() {
  const choices = { auto: "CRAFTER.Theme.Auto" };
  for (const t of themes.values()) choices[t.id] = t.label;
  return choices;
}

export const THEME_SETTING = "theme";
export { MODULE_ID };
