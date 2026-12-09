import { MODULE_ID, API_VERSION, HOOKS } from "./constants.mjs";
import { registerSettings, getSetting, setSetting } from "./api/settings.mjs";
import { registerRuleset, getRuleset, listRulesets, getActiveRuleset } from "./api/rulesets.mjs";
import { postChatCard } from "./api/chat.mjs";
import { performCheck } from "./api/checks.mjs";
import { registerKoreanSettings, applyKoreanStyles } from "./korean.mjs";
import {
  registerTheme, listThemes, applyTheme, resolveThemeId,
  registerBuiltinThemes, themeSettingChoices, THEME_SETTING
} from "./api/themes.mjs";

const api = Object.freeze({
  version: API_VERSION,
  HOOKS,
  registerSettings, getSetting, setSetting,
  registerRuleset, getRuleset, listRulesets, getActiveRuleset,
  postChatCard,
  performCheck,
  registerTheme, listThemes,
  applyTheme: () => applyCurrentTheme()
});

function applyCurrentTheme() {
  const choice = getSetting(THEME_SETTING);
  applyTheme(resolveThemeId(choice, getActiveRuleset()));
}

Hooks.once("init", () => {
  registerKoreanSettings();
  registerBuiltinThemes();
  game.modules.get(MODULE_ID).api = api;
  globalThis.CrafterCore = api;
  console.log(`${MODULE_ID} | 초기화 (API v${API_VERSION})`);
  // 룰 모듈은 이 훅에서 registerRuleset()과 registerSettings()를 호출한다.
  // init 단계라서 룰 모듈 설정도 정상적으로 설정 창에 나타난다.
  Hooks.callAll(HOOKS.READY, api);

  // 룰 모듈이 테마를 등록한 뒤에 선택지를 만든다.
  registerSettings(MODULE_ID, {
    [THEME_SETTING]: {
      name: "CRAFTER.Settings.Theme.Name",
      hint: "CRAFTER.Settings.Theme.Hint",
      scope: "client",
      type: String,
      choices: themeSettingChoices(),
      default: "auto",
      onChange: applyCurrentTheme
    }
  });
});

Hooks.once("setup", () => {
  applyKoreanStyles();
  applyCurrentTheme();
});

Hooks.once("ready", () => {
  const active = getActiveRuleset();
  console.log(`${MODULE_ID} | 활성 룰셋: ${active?.id ?? "없음"}`);
});
