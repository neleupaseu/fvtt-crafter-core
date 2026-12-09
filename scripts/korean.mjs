import { MODULE_ID } from "./constants.mjs";
import { registerSettings, getSetting } from "./api/settings.mjs";

/** 한국어 화면 보정: 폰트, 어절 단위 줄바꿈 */
export function registerKoreanSettings() {
  registerSettings(MODULE_ID, {
    koreanFont: {
      name: "CRAFTER.Settings.KoreanFont.Name",
      hint: "CRAFTER.Settings.KoreanFont.Hint",
      scope: "client",
      type: Boolean,
      default: true,
      onChange: applyKoreanStyles
    },
    keepAll: {
      name: "CRAFTER.Settings.KeepAll.Name",
      hint: "CRAFTER.Settings.KeepAll.Hint",
      scope: "client",
      type: Boolean,
      default: true,
      onChange: applyKoreanStyles
    },
    typography: {
      name: "CRAFTER.Settings.Typography.Name",
      hint: "CRAFTER.Settings.Typography.Hint",
      scope: "client",
      type: Boolean,
      default: true,
      onChange: applyKoreanStyles
    }
  });
}

export function applyKoreanStyles() {
  const root = document.documentElement;
  root.classList.toggle("crafter-ko-font", getSetting("koreanFont"));
  root.classList.toggle("crafter-keep-all", getSetting("keepAll"));
  root.classList.toggle("crafter-ko-typo", getSetting("typography"));
}
