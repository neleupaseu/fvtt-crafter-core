import { MODULE_ID } from "../constants.mjs";
import { onSocket, emitSocket } from "./socket.mjs";

/**
 * 월드 공용 저장소 (단서 보드, 위키 등).
 * 월드 설정은 GM만 쓸 수 있으므로, 플레이어의 변경은 접속 중인 GM에게 보내 대신 저장한다.
 * canWrite(user, op, item, prev)로 저장소마다 권한을 정한다.
 */
const stores = new Map();
const settingKey = key => `store.${key}`;
export const storeHook = key => `crafterCore.store.${key}`;

export function registerStore(key, { canWrite = user => user.isGM } = {}) {
  stores.set(key, { canWrite });
  game.settings.register(MODULE_ID, settingKey(key), {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(storeHook(key))
  });
}

let socketReady = false;
export function initWorldStore() {
  if (socketReady) return;
  socketReady = true;
  onSocket("storeOp", async (p, { senderId }) => {
    const leader = game.users.activeGM ?? game.users.find(u => u.isGM && u.active);
    if (leader?.id !== game.user.id) return;   // 접속한 GM 중 한 명만 저장
    const user = game.users.get(senderId);
    if (user) await apply(p.key, p.op, p.item ?? p.id, user);
  });
}

export function getItems(key) {
  return Object.values(game.settings.get(MODULE_ID, settingKey(key)) ?? {});
}
export function getItem(key, id) {
  return (game.settings.get(MODULE_ID, settingKey(key)) ?? {})[id];
}

export const newId = () => foundry.utils.randomID?.(12) ?? Math.random().toString(36).slice(2, 14);

async function apply(key, op, arg, user) {
  const store = stores.get(key);
  const all = foundry.utils.deepClone(game.settings.get(MODULE_ID, settingKey(key)) ?? {});
  const id = op === "remove" ? arg : arg.id;
  const prev = all[id];
  if (!store?.canWrite(user, op, op === "remove" ? null : arg, prev)) {
    console.warn(`crafter-core | ${user.name}의 ${key} ${op} 요청을 거절했어요 (권한 없음).`);
    return false;
  }
  if (op === "remove") delete all[id];
  else all[id] = { ...(prev ?? { createdBy: user.id, createdAt: Date.now() }), ...arg, updatedAt: Date.now() };
  await game.settings.set(MODULE_ID, settingKey(key), all);
  return true;
}

function hasGM() { return game.users.some(u => u.isGM && u.active); }

async function request(key, op, arg) {
  if (game.user.isGM) return apply(key, op, arg, game.user);
  if (!hasGM()) { ui.notifications.warn("GM이 접속해 있을 때만 저장할 수 있어요."); return false; }
  emitSocket("storeOp", { key, op, ...(op === "remove" ? { id: arg } : { item: arg }) }, { local: false });
  return true;
}

export const upsertItem = (key, item) => request(key, "upsert", { id: item.id ?? newId(), ...item });
export const removeItem = (key, id) => request(key, "remove", id);
