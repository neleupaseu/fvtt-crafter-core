import { MODULE_ID } from "../constants.mjs";
import { applyPreset as applyBuiltin } from "../features/registry.mjs";
import { registerStore, getItems, upsertItem, removeItem, storeHook, newId } from "../net/world-store.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { toast, formModal, confirmBox, esc } from "../ui/overlay.mjs";
import { download } from "./backup.mjs";

/**
 * 기능 프리셋 저장·공유.
 * - 내 프리셋: 내 브라우저에 저장 (나만 보임)
 * - 공유 프리셋: GM이 월드에 저장 → 플레이어 기능 관리 창 목록에 바로 뜸. 파일 주고받기 필요 없음
 * - GM '모두에게 추천': 접속한 플레이어에게 [적용] 버튼이 달린 알림을 띄움
 * - 다른 월드로 옮길 때만 파일 내보내기/불러오기
 */
const KEY = "presets";
const MINE = "myPresets";
export const PRESETS_CHANGED = storeHook(KEY);

export const BUILTIN_PRESETS = [
  { id: "builtin:light", name: "가볍게", desc: "저사양용. 유리 효과 끄고 움직임 줄이기", builtin: "light" },
  { id: "builtin:default", name: "기본", desc: "처음 설치한 상태", builtin: "default" },
  { id: "builtin:all", name: "모두 켜기", desc: "모든 기능 켜기", builtin: "all" }
];

export function initPresets() {
  registerStore(KEY);
  game.settings.register(MODULE_ID, MINE, { scope: "client", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(PRESETS_CHANGED) });
  onSocket("presetSuggest", ({ id }, { senderId }) => {
    if (game.user.isGM) return;
    const p = getItems(KEY).find(x => x.id === id);
    if (!p) return;
    toast({ icon: "fa-solid fa-wand-magic-sparkles", tone: "info", duration: 0,
      title: `GM이 '${p.name}' 프리셋을 추천했어요`, body: p.desc || "눌러서 바로 적용할 수 있어요.",
      actions: [{ label: "적용", onClick: () => applySavedPreset(id) }, { label: "나중에", onClick: () => {} }] });
  });
}

/** 패널 목록: 기본 제공 → 공유 → 내 것 */
export function listPresets() {
  const shared = getItems(KEY).sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "ko")).map(p => ({ ...p, shared: true, canDelete: game.user.isGM }));
  const mine = Object.values(game.settings.get(MODULE_ID, MINE) ?? {}).map(p => ({ ...p, mine: true, canDelete: true }));
  return { builtin: BUILTIN_PRESETS, shared, mine };
}

function findPreset(id) {
  const { builtin, shared, mine } = listPresets();
  return [...builtin, ...shared, ...mine].find(p => p.id === id);
}

const snapshot = scope => foundry.utils.deepClone(game.settings.get(MODULE_ID, scope === "world" ? "featuresWorld" : "featuresClient") ?? {});

export async function applySavedPreset(id) {
  const p = findPreset(id);
  if (!p) return ui.notifications.warn("프리셋을 찾지 못했어요.");
  if (p.builtin) await applyBuiltin(p.builtin);
  else {
    if (p.client) await game.settings.set(MODULE_ID, "featuresClient", foundry.utils.deepClone(p.client));
    if (p.world && game.user.isGM) await game.settings.set(MODULE_ID, "featuresWorld", foundry.utils.deepClone(p.world));
  }
  ui.notifications.info(`프리셋 '${p.name}'을 적용했어요.`);
}

/** 지금 설정을 프리셋으로 저장 */
export async function saveCurrentPreset() {
  const isGM = game.user.isGM;
  const fields = [
    { name: "name", type: "text", label: "이름", placeholder: "예: 공포 세션용, 노트북용" },
    { name: "desc", type: "text", label: "설명 (선택)", placeholder: "어떤 때 쓰면 좋은지" }
  ];
  if (isGM) fields.push(
    { name: "shared", type: "checkbox", label: "플레이어에게 공유 (모두의 프리셋 목록에 떠요)", checked: true },
    { name: "world", type: "checkbox", label: "월드 기능 설정도 함께 저장 (GM이 적용할 때만 쓰여요)", checked: false }
  );
  const res = await formModal({ title: "프리셋 저장", icon: "fa-solid fa-floppy-disk", submitLabel: "저장",
    intro: "지금 켜고 끈 기능과 옵션을 그대로 저장해요.", fields });
  if (!res?.name) return;
  const preset = { id: newId(), name: res.name, desc: res.desc, client: snapshot("client"), ...(res.world ? { world: snapshot("world") } : {}), savedAt: Date.now(), by: game.user.name };
  if (isGM && res.shared) await upsertItem(KEY, preset);
  else {
    const mine = foundry.utils.deepClone(game.settings.get(MODULE_ID, MINE) ?? {});
    mine[preset.id] = preset;
    await game.settings.set(MODULE_ID, MINE, mine);
  }
  ui.notifications.info(`'${res.name}' 프리셋을 저장했어요.`);
  return preset.id;
}

export async function deletePreset(id) {
  const p = findPreset(id);
  if (!p || p.builtin) return;
  const ok = await confirmBox({ title: "프리셋 삭제", icon: "fa-solid fa-trash", text: `'${p.name}' 프리셋을 지울까요?`, confirmLabel: "지우기", danger: true });
  if (!ok) return;
  if (p.shared) await removeItem(KEY, id);
  else {
    const mine = foundry.utils.deepClone(game.settings.get(MODULE_ID, MINE) ?? {});
    delete mine[id];
    await game.settings.set(MODULE_ID, MINE, mine);
  }
}

/** GM: 접속한 플레이어에게 추천 알림 */
export function suggestPreset(id) {
  const p = findPreset(id);
  if (!p?.shared) return ui.notifications.warn("공유 프리셋만 추천할 수 있어요.");
  emitSocket("presetSuggest", { id }, { local: false });
  ui.notifications.info(`접속한 플레이어에게 '${p.name}'을 추천했어요.`);
}

/** 다른 월드로 옮길 때: 파일 */
export function exportPreset(id) {
  const p = findPreset(id);
  if (!p || p.builtin) return ui.notifications.warn("저장한 프리셋을 골라 주세요.");
  const { canDelete, shared, mine, ...data } = p;
  download({ kind: "crafter-preset", version: game.modules.get(MODULE_ID)?.version, preset: data }, `crafter-프리셋-${p.name}.json`);
}

export function importPreset() {
  const pick = document.createElement("input");
  pick.type = "file"; pick.accept = ".json,application/json";
  pick.addEventListener("change", async () => {
    try {
      const json = JSON.parse(await pick.files[0].text());
      if (json.kind !== "crafter-preset" || !json.preset) throw new Error("프리셋 파일이 아니에요.");
      const preset = { ...json.preset, id: newId() };
      if (game.user.isGM) await upsertItem(KEY, preset);
      else {
        const mine = foundry.utils.deepClone(game.settings.get(MODULE_ID, MINE) ?? {});
        mine[preset.id] = preset;
        await game.settings.set(MODULE_ID, MINE, mine);
      }
      ui.notifications.info(`'${preset.name}' 프리셋을 ${game.user.isGM ? "공유 목록에" : "내 목록에"} 추가했어요.`);
    } catch (err) { ui.notifications.error(err.message ?? "불러오지 못했어요."); }
  });
  pick.click();
}
