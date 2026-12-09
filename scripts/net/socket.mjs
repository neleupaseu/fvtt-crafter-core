import { MODULE_ID } from "../constants.mjs";

const CHANNEL = `module.${MODULE_ID}`;
const handlers = new Map();

/** 소켓 수신 등록 (setup 단계에서 한 번) */
export function initSocket() {
  game.socket.on(CHANNEL, packet => dispatch(packet, false));
}

/** type별 처리기 등록. handler(payload, { senderId, local }) */
export function onSocket(type, handler) {
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(handler);
}

/**
 * 다른 클라이언트에 보낸다. 소켓은 보낸 사람에게 되돌아오지 않으므로 local=true면 자기 화면에도 바로 처리한다.
 * @param {string} type
 * @param {object} payload
 * @param {object} [opts]
 * @param {boolean} [opts.local=true]
 * @param {string[]} [opts.recipients]  받을 사용자 id. 생략 시 전체
 */
export function emitSocket(type, payload = {}, { local = true, recipients } = {}) {
  const packet = { type, payload, senderId: game.user.id, recipients: recipients ?? null };
  game.socket.emit(CHANNEL, packet);
  if (local) dispatch(packet, true);
}

function dispatch(packet, local) {
  if (!packet?.type) return;
  if (packet.recipients && !packet.recipients.includes(game.user.id)) return;
  for (const h of handlers.get(packet.type) ?? []) {
    try { h(packet.payload ?? {}, { senderId: packet.senderId, local }); }
    catch (err) { console.error(`crafter-core | 소켓 처리 실패 (${packet.type})`, err); }
  }
}

export function gmIds() {
  return game.users.filter(u => u.isGM).map(u => u.id);
}
