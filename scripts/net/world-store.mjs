import { MODULE_ID } from "../constants.mjs";
import { onSocket, emitSocket } from "./socket.mjs";

/**
 * 월드 공용 저장소 (단서 보드, 위키 등).
 * 월드 설정은 GM만 쓸 수 있으므로, 플레이어의 변경은 접속 중인 GM에게 보내 대신 저장한다.
 * canWrite(user, op, item, prev, all)로 저장소마다 권한을 정한다.
 * op: upsert(합치기) · put(통째로 바꾸기, 되돌리기용) · remove · batch(여러 개를 한 번에 저장).
 * trash: true(또는 항목을 고르는 함수)인 저장소는 지운 항목을 "store.<key>.trash"에 7일 동안 모아 둔다.
 * shards: { 이름: item => boolean } 을 주면 항목을 종류별 설정("store.<key>.<이름>")에 나눠 담는다.
 *   바뀐 칸만 다시 저장하므로, 큰 그림 선이 많아도 카드 하나 옮길 때 전체를 다시 쓰지 않는다.
 *   예전처럼 기본 칸에 있던 항목은 그대로 읽히고, 고칠 때 제 칸으로 옮겨진다(migrateStore로 한 번에 옮길 수도 있다).
 */
const stores = new Map();
const settingKey = key => `store.${key}`;
export const storeHook = key => `crafterCore.store.${key}`;

const trashKey = key => `store.${key}.trash`;
const TRASH_DAYS = 7, TRASH_MAX = 200;

const shardKey = (key, name) => name ? `store.${key}.${name}` : settingKey(key);

export function registerStore(key, { canWrite = user => user.isGM, trash = false, shards = null } = {}) {
  const names = shards ? Object.keys(shards) : [];
  stores.set(key, { canWrite, trash, shards, names });
  for (const name of [null, ...names]) game.settings.register(MODULE_ID, shardKey(key, name), {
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

/** 칸 이름 → { id → 항목 } (기본 칸은 "") */
function readShards(key) {
  const st = stores.get(key);
  const out = { "": game.settings.get(MODULE_ID, settingKey(key)) ?? {} };
  for (const name of st?.names ?? []) out[name] = game.settings.get(MODULE_ID, shardKey(key, name)) ?? {};
  return out;
}
const shardOf = (st, item) => st?.names.find(n => st.shards[n](item)) ?? "";

export function getItems(key) {
  const sh = readShards(key);
  const seen = new Map();
  // 나눈 칸이 기본 칸보다 새것: 옮기는 중 겹치면 나눈 칸 것을 쓴다
  for (const name of Object.keys(sh)) for (const [id, v] of Object.entries(sh[name])) if (name || !seen.has(id)) seen.set(id, v);
  return [...seen.values()];
}
export function getItem(key, id) {
  const sh = readShards(key);
  for (const name of Object.keys(sh).reverse()) if (sh[name][id]) return sh[name][id];
  return undefined;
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
  const sh = foundry.utils.deepClone(readShards(key));
  const where = new Map();   // id → 지금 들어 있는 칸
  for (const name of Object.keys(sh)) for (const id of Object.keys(sh[name])) if (name || !where.has(id)) where.set(id, name);
  const all = {};
  for (const [id, name] of where) all[id] = sh[name][id];
  const dirty = new Set();
  const ops = op === "batch" ? (Array.isArray(arg) ? arg : []) : [{ op, ...(op === "remove" ? { id: arg } : { item: arg }) }];
  const group = ops.length > 1 ? newId() : null;
  const binned = [];
  for (const o of ops) {
    const id = o.op === "remove" ? o.id : o.item?.id;
    if (!id || !["upsert", "put", "remove"].includes(o.op)) continue;
    const prev = all[id];
    if (!store?.canWrite(user, o.op, o.op === "remove" ? null : o.item, prev, all)) {
      console.warn(`crafter-core | ${user.name}의 ${key} ${o.op} 요청을 거절했어요 (권한 없음).`);
      if (op !== "batch") return false;
      continue;
    }
    // 예전 자리에서 뺀다 (기본 칸과 나눈 칸 양쪽에 있을 수 있음)
    const drop = () => { for (const name of Object.keys(sh)) if (sh[name][id]) { delete sh[name][id]; dirty.add(name); } };
    if (o.op === "remove") {
      if (!prev) continue;
      drop();
      delete all[id];
      if (store.trash && (typeof store.trash !== "function" || store.trash(prev))) binned.push({ item: prev, deletedAt: Date.now(), deletedBy: user.id, group });
      continue;
    }
    const next = o.op === "put" ? { ...o.item, updatedAt: Date.now() }
      : { ...(prev ?? { createdBy: user.id, createdAt: Date.now() }), ...o.item, updatedAt: Date.now() };
    drop();
    const to = shardOf(store, next);
    sh[to][id] = next;
    all[id] = next;
    dirty.add(to);
  }
  if (!dirty.size) return false;
  for (const name of dirty) await game.settings.set(MODULE_ID, shardKey(key, name || null), sh[name]);
  if (binned.length) await game.settings.set(MODULE_ID, trashKey(key), [...binned, ...getTrash(key)].slice(0, TRASH_MAX));
  return true;
}

/** 기본 칸에 남아 있는 항목을 제 칸으로 한 번에 옮긴다 (GM, 나눈 저장소만) */
export async function migrateStore(key) {
  const st = stores.get(key);
  if (!game.user.isGM || !st?.names.length) return 0;
  const base = game.settings.get(MODULE_ID, settingKey(key)) ?? {};
  const move = Object.values(base).filter(i => shardOf(st, i));
  if (!move.length) return 0;
  const run = queue.then(async () => {
    const sh = foundry.utils.deepClone(readShards(key));
    for (const i of move) { delete sh[""][i.id]; sh[shardOf(st, i)][i.id] ??= i; }
    for (const name of Object.keys(sh)) await game.settings.set(MODULE_ID, shardKey(key, name || null), sh[name]);
    return move.length;
  });
  queue = run.catch(() => 0);
  return run;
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
