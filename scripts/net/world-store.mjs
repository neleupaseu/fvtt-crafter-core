import { MODULE_ID } from "../constants.mjs";
import { onSocket, emitSocket } from "./socket.mjs";

/**
 * 월드 공용 저장소 (단서 보드, 위키 등).
 * 월드 설정은 GM만 쓸 수 있으므로, 플레이어의 변경은 접속 중인 GM에게 보내 대신 저장한다.
 * canWrite(user, op, item, prev, all)로 저장소마다 권한을 정한다.
 * op: upsert(합치기) · put(통째로 바꾸기, 되돌리기용) · remove · batch(여러 개를 한 번에 저장).
 * trash: true(또는 항목을 고르는 함수)인 저장소는 지운 항목을 "store.<key>.trash"에 7일 동안 모아 둔다.
 */
const stores = new Map();
const settingKey = key => `store.${key}`;
export const storeHook = key => `crafterCore.store.${key}`;

const trashKey = key => `store.${key}.trash`;
const TRASH_DAYS = 7, TRASH_MAX = 200;

export function registerStore(key, { canWrite = user => user.isGM, trash = false } = {}) {
  stores.set(key, { canWrite, trash });
  game.settings.register(MODULE_ID, settingKey(key), {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => Hooks.callAll(storeHook(key))
  });
  if (trash) game.settings.register(MODULE_ID, trashKey(key), {
    scope: "world", config: false, type: Array, default: [],
    onChange: () => Hooks.callAll(`${storeHook(key)}.trash`)
  });
}

/** 휴지통: [{ item, deletedAt, deletedBy, group }] 최근 것이 앞 */
export function getTrash(key) {
  const cut = Date.now() - TRASH_DAYS * 864e5;
  return (game.settings.get(MODULE_ID, trashKey(key)) ?? []).filter(t => t.deletedAt > cut);
}

let socketReady = false;
export function initWorldStore() {
  if (socketReady) return;
  socketReady = true;
  onSocket("storeOp", async (p, { senderId }) => {
    const leader = game.users.activeGM ?? game.users.find(u => u.isGM && u.active);
    if (leader?.id !== game.user.id) return;   // 접속한 GM 중 한 명만 저장
    const user = game.users.get(senderId);
    if (user) await apply(p.key, p.op, p.ops ?? p.item ?? p.id, user);
  });
}

export function getItems(key) {
  return Object.values(game.settings.get(MODULE_ID, settingKey(key)) ?? {});
}
export function getItem(key, id) {
  return (game.settings.get(MODULE_ID, settingKey(key)) ?? {})[id];
}

export const newId = () => foundry.utils.randomID?.(12) ?? Math.random().toString(36).slice(2, 14);

// 저장은 한 번에 하나씩: 동시에 온 요청이 서로의 변경을 덮어쓰지 않게
let queue = Promise.resolve();
function apply(key, op, arg, user) {
  const run = queue.then(() => applyNow(key, op, arg, user));
  queue = run.catch(() => false);
  return run;
}

async function applyNow(key, op, arg, user) {
  const store = stores.get(key);
  const all = foundry.utils.deepClone(game.settings.get(MODULE_ID, settingKey(key)) ?? {});
  const ops = op === "batch" ? (Array.isArray(arg) ? arg : []) : [{ op, ...(op === "remove" ? { id: arg } : { item: arg }) }];
  const group = ops.length > 1 ? newId() : null;
  const binned = [];
  let changed = false;
  for (const o of ops) {
    const id = o.op === "remove" ? o.id : o.item?.id;
    if (!id || !["upsert", "put", "remove"].includes(o.op)) continue;
    const prev = all[id];
    if (!store?.canWrite(user, o.op, o.op === "remove" ? null : o.item, prev, all)) {
      console.warn(`crafter-core | ${user.name}의 ${key} ${o.op} 요청을 거절했어요 (권한 없음).`);
      if (op !== "batch") return false;
      continue;
    }
    if (o.op === "remove") {
      if (!prev) continue;
      delete all[id];
      if (store.trash && (typeof store.trash !== "function" || store.trash(prev))) binned.push({ item: prev, deletedAt: Date.now(), deletedBy: user.id, group });
    } else if (o.op === "put") all[id] = { ...o.item, updatedAt: Date.now() };
    else all[id] = { ...(prev ?? { createdBy: user.id, createdAt: Date.now() }), ...o.item, updatedAt: Date.now() };
    changed = true;
  }
  if (!changed) return false;
  await game.settings.set(MODULE_ID, settingKey(key), all);
  if (binned.length) await game.settings.set(MODULE_ID, trashKey(key), [...binned, ...getTrash(key)].slice(0, TRASH_MAX));
  return true;
}

/** 휴지통에서 꺼내기(GM만): 같은 묶음으로 지운 것(카드와 실)을 함께 되살린다 */
export async function restoreTrash(key, index) {
  if (!game.user.isGM) return false;
  const list = getTrash(key);
  const t = list[index];
  if (!t) return false;
  const back = list.filter(x => x === t || (t.group && x.group === t.group));
  await apply(key, "batch", back.map(x => ({ op: "put", item: x.item })), game.user);
  await game.settings.set(MODULE_ID, trashKey(key), list.filter(x => !back.includes(x)));
  return true;
}
export async function emptyTrash(key) {
  if (game.user.isGM) await game.settings.set(MODULE_ID, trashKey(key), []);
}

function hasGM() { return game.users.some(u => u.isGM && u.active); }

async function request(key, op, arg) {
  if (game.user.isGM) return apply(key, op, arg, game.user);
  if (!hasGM()) { ui.notifications.warn("GM이 접속해 있을 때만 저장할 수 있어요."); return false; }
  emitSocket("storeOp", { key, op, ...(op === "remove" ? { id: arg } : op === "batch" ? { ops: arg } : { item: arg }) }, { local: false });
  return true;
}

export const upsertItem = (key, item) => request(key, "upsert", { id: item.id ?? newId(), ...item });
export const removeItem = (key, id) => request(key, "remove", id);
export const putItem = (key, item) => request(key, "put", item);
/** ops: [{ op: "upsert"|"put", item } | { op: "remove", id }] → 한 번에 저장 */
export const batchItems = (key, ops) => ops.length ? request(key, "batch", ops) : Promise.resolve(false);
