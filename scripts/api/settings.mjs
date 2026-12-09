import { MODULE_ID } from "../constants.mjs";

/**
 * 모듈 네임스페이스 아래 설정을 한 번에 등록하는 도우미.
 * @param {string} namespace  모듈 id (룰 모듈은 자기 id를 넘긴다)
 * @param {Record<string, object>} defs  key → game.settings.register 옵션
 */
export function registerSettings(namespace, defs) {
  for (const [key, def] of Object.entries(defs)) {
    game.settings.register(namespace, key, {
      scope: "world",
      config: true,
      ...def
    });
  }
}

export function getSetting(key, namespace = MODULE_ID) {
  return game.settings.get(namespace, key);
}

export function setSetting(key, value, namespace = MODULE_ID) {
  return game.settings.set(namespace, key, value);
}
