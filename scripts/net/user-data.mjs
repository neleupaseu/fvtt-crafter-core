import { MODULE_ID } from "../constants.mjs";
import { onSocket, emitSocket, gmIds } from "./socket.mjs";

/**
 * 사용자별 공개 데이터(채팅 색상, 입력 중 문구 등).
 * 기본은 자기 User 문서의 플래그에 저장하고, 권한 문제로 실패하면 GM에게 대신 저장을 부탁한다(월드 설정).
 */
const SETTING = "userData";
export const USER_DATA_CHANGED = "crafterCore.userDataChanged";

export function initUserData() {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(USER_DATA_CHANGED)
  });
  onSocket("userData", async ({ userId, key, value }) => {
    if (!game.user.isGM || game.users.find(u => u.isGM && u.active)?.id !== game.user.id) return;
    const all = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? {});
    all[userId] = { ...(all[userId] ?? {}), [key]: value };
    await game.settings.set(MODULE_ID, SETTING, all);
  });
  Hooks.on("updateUser", (user, changes) => {
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) Hooks.callAll(USER_DATA_CHANGED, user);
  });
}

export function getUserData(user, key) {
  if (!user) return undefined;
  return user.getFlag?.(MODULE_ID, key) ?? game.settings.get(MODULE_ID, SETTING)?.[user.id]?.[key];
}

export async function setUserData(key, value) {
  try {
    await game.user.setFlag(MODULE_ID, key, value);
  } catch (err) {
    console.warn("crafter-core | 사용자 플래그 저장 실패, GM에게 저장을 부탁합니다.", err);
    emitSocket("userData", { userId: game.user.id, key, value }, { recipients: gmIds(), local: game.user.isGM });
  }
}
