import { initDiagnostics, runDiagnostics, downloadReport } from "./tools/diagnostics.mjs";
import { initPresets } from "./tools/presets.mjs";
import { registerRuleProfile, registerRuleProfileSettings, getRuleProfile, listRuleProfiles } from "./api/rule-profiles.mjs";
import { openProfileEditor } from "./tools/profile-editor.mjs";
import { registerThemeSettings, TOKENS } from "./api/themes.mjs";
import { initThemeStore, openThemeEditor } from "./tools/theme-editor.mjs";
import { registerBackupSection } from "./tools/backup.mjs";
import { toggleSpotlight, toggleOwnSpotlight } from "./features/spotlight.mjs";
import { getAdvantages, addAdvantage, ADVANTAGE_HOOK } from "./features/recap.mjs";
import { openDiceStats } from "./features/dice-stats.mjs";
import { showIntro } from "./features/intro.mjs";
import { registerCard } from "./features/safety-cards.mjs";
import { MODULE_ID, API_VERSION, HOOKS } from "./constants.mjs";
import { registerSettings, getSetting, setSetting } from "./api/settings.mjs";
import { registerRuleset, getRuleset, listRulesets, getActiveRuleset } from "./api/rulesets.mjs";
import { postChatCard } from "./api/chat.mjs";
import { performCheck } from "./api/checks.mjs";
import { registerTheme, listThemes, registerBuiltinThemes } from "./api/themes.mjs";
import {
  registerFeature, registerCategory, getFeature, listFeatures, getFeatureState, isEnabled,
  setFeatureEnabled, setFeatureOption, registerFeatureSettings, activateFeatures, reconcile, cssFeature
} from "./features/registry.mjs";
import { registerBuiltinFeatures } from "./features/builtin.mjs";
import { FeaturePanel } from "./apps/feature-panel.mjs";
import { initSocket } from "./net/socket.mjs";
import { initUserData } from "./net/user-data.mjs";
import { initWorldStore } from "./net/world-store.mjs";
import { openWiki } from "./features/wiki.mjs";
import { openClueBoard } from "./features/clue-board.mjs";
import { createNote } from "./features/notes.mjs";
import { startTimer, stopTimer } from "./features/timer.mjs";
import { openBoard, createCard as createBoardCard, registerBoardPart } from "./features/board/board.mjs";
import { openPalette, runLine, registerPaletteResolver, registerPaletteSyntax } from "./features/chat-palette.mjs";
import { openSceneDefaults, saveFromScene } from "./features/scene-defaults.mjs";
import { detachWindow } from "./ui/window.mjs";
import { registerToolEntry } from "./features/tools-menu.mjs";
import { openShareDialog, openTagEditor } from "./features/handout.mjs";
import { openChatSettings } from "./features/chat-tools.mjs";

const api = Object.freeze({
  version: API_VERSION,
  HOOKS,
  // 설정
  registerSettings, getSetting, setSetting,
  // 룰셋·판정
  registerRuleset, getRuleset, listRulesets, getActiveRuleset,
  postChatCard, performCheck,
  // 테마
  registerTheme, listThemes, THEME_TOKENS: TOKENS,
  openThemeEditor: id => openThemeEditor(id),
  // 룰 프로필 (판정 기준·보상)
  registerRuleProfile, getRuleProfile, listRuleProfiles,
  openRuleProfileEditor: () => openProfileEditor(),
  // 기능
  registerFeature, registerCategory, getFeature, listFeatures, getFeatureState, isEnabled,
  setFeatureEnabled, setFeatureOption, cssFeature,
  refreshFeatures: () => reconcile({ force: true }),
  openFeaturePanel: () => FeaturePanel.open(),
  // 도구
  shareHandout: doc => openShareDialog(typeof doc === "string" ? { image: { src: doc, title: "이미지" } } : { doc }),
  editPlayerTags: () => openTagEditor(),
  openChatSettings: () => openChatSettings(),
  openWiki: id => openWiki(id),
  openClueBoard: () => openClueBoard(),
  createNote: style => createNote(style),
  // 연출·세션
  spotlight: (actor, token) => toggleSpotlight(actor, token),
  registerCard,
  getAdvantages, addAdvantage, ADVANTAGE_HOOK,
  openDiceStats: () => openDiceStats(),
  startTimer, stopTimer, registerToolEntry,
  openPalette, runPaletteLine: (actor, line) => runLine(actor, line), registerPaletteResolver, registerPaletteSyntax,
  openSceneDefaults, saveSceneDefaults: scene => saveFromScene(scene ?? canvas?.scene),
  detachWindow,
  openBoard, createBoardCard, registerBoardPart,
  // 관리
  registerBackupSection,
  startTutorial: () => showIntro(),
  runDiagnostics: () => runDiagnostics(),
  downloadDiagnostics: async () => downloadReport(await runDiagnostics())
});

Hooks.once("init", () => {
  game.modules.get(MODULE_ID).api = api;
  globalThis.CrafterCore = api;

  registerFeatureSettings();
  registerBuiltinThemes();
  registerBuiltinFeatures();

  // 설정 창 > 모듈 설정에 "기능 관리" 버튼
  game.settings.registerMenu(MODULE_ID, "featurePanel", {
    name: "CRAFTER.Panel.Title",
    label: "CRAFTER.Panel.Open",
    hint: "CRAFTER.Panel.Hint",
    icon: "fa-solid fa-sliders",
    type: FeaturePanel,
    restricted: false
  });

  // 단축키: Ctrl+Shift+K
  game.keybindings.register(MODULE_ID, "openFeaturePanel", {
    name: "CRAFTER.Panel.Title",
    editable: [{ key: "KeyK", modifiers: ["Control", "Shift"] }],
    onDown: () => { FeaturePanel.open(); return true; }
  });

  // 단축키: Alt+V 캐릭터 강조
  game.keybindings.register(MODULE_ID, "spotlight", {
    name: "캐릭터 강조 (연출) 켜기/끄기",
    hint: "내 캐릭터(또는 선택한 토큰)를 화면에 크게 띄워요. 다른 단축키와 겹치면 여기서 바꾸세요.",
    editable: [{ key: "KeyV", modifiers: ["Alt"] }],
    onDown: () => { toggleOwnSpotlight(); return true; }
  });

  // 단축키: Alt+P 채팅 팔레트
  game.keybindings.register(MODULE_ID, "palette", {
    name: "채팅 팔레트 열기",
    hint: "브라우저·운영체제 메뉴 단축키와 겹치면 여기서 다른 키로 바꾸세요.",
    editable: [{ key: "KeyP", modifiers: ["Alt"] }],
    onDown: () => { openPalette(); return true; }
  });

  // 단축키: Alt+B 수사 보드
  game.keybindings.register(MODULE_ID, "board", {
    name: "수사 보드 열기·닫기",
    hint: "브라우저·운영체제 메뉴 단축키와 겹치면 여기서 다른 키로 바꾸세요.",
    editable: [{ key: "KeyB", modifiers: ["Alt"] }],
    onDown: () => { openBoard(); return true; }
  });

  console.log(`${MODULE_ID} | 초기화 (API v${API_VERSION})`);
  // 룰 모듈은 이 훅에서 registerRuleset / registerTheme / registerFeature를 호출한다.
  Hooks.callAll(HOOKS.READY, api);
});

Hooks.once("setup", () => {
  initSocket();
  initUserData();
  initWorldStore();
  initDiagnostics();
  initPresets();
  registerRuleProfileSettings();
  registerThemeSettings();
  initThemeStore();
  activateFeatures();
});

Hooks.once("ready", () => {
  // 룰셋이 정해진 뒤 '자동' 테마 등을 다시 맞춘다.
  reconcile({ force: true });
  const active = getActiveRuleset();
  console.log(`${MODULE_ID} | 활성 룰셋: ${active?.id ?? "없음"}, 켜진 기능 ${listFeatures().filter(f => isEnabled(f.id)).length}개`);
});
