import { HOOKS } from "../constants.mjs";

/**
 * @typedef {object} RulesetDefinition
 * @property {string}   id            고유 id (예: "coc7", "triangle-agency")
 * @property {string}   label         표시 이름 또는 i18n 키
 * @property {string[]} [systems]     연결할 게임 시스템 id. 비우면 어떤 시스템에서도 쓸 수 있음
 * @property {number}   [priority=0]  같은 시스템에 여러 룰셋이 있을 때 우선순위
 * @property {(request: object) => Promise<object>|object} [resolveCheck]
 *           판정 처리기. request를 받아 { total, outcome, outcomeLabel, details } 등을 돌려준다.
 * @property {string}   [chatTemplate] 판정 결과 채팅 카드 템플릿 경로 (기본: 코어 템플릿)
 * @property {Record<string, object>} [settings] 룰셋 전용 설정 (registerSettings 형식)
 * @property {string}   [settingsNamespace] 설정을 등록할 모듈 id
 * @property {string}   [theme]       테마 설정이 "자동"일 때 쓸 테마 id (registerTheme으로 등록)
 * @property {object}   [profile]     룰 프로필 (주사위 판정 기준·지난 이야기 보상). rule-profiles.mjs의 RuleProfile 형식
 * @property {{get:Function,set:Function,description?:string,scope?:string}} [backup] 데이터 백업에 넣을 룰 데이터
 */

const registry = new Map();

export function registerRuleset(def) {
  if (!def?.id) throw new Error("crafter-core | registerRuleset: id가 필요합니다.");
  if (registry.has(def.id)) {
    console.warn(`crafter-core | 룰셋 "${def.id}"을(를) 덮어씁니다.`);
  }
  const ruleset = Object.freeze({ systems: [], priority: 0, ...def });
  registry.set(ruleset.id, ruleset);
  Hooks.callAll(HOOKS.RULESET_REGISTERED, ruleset);
  return ruleset;
}

export function getRuleset(id) {
  return registry.get(id);
}

export function listRulesets() {
  return [...registry.values()];
}

/** 현재 월드의 게임 시스템에 맞는 룰셋 중 우선순위가 가장 높은 것 */
export function getActiveRuleset() {
  const systemId = game.system?.id;
  const candidates = listRulesets()
    .filter(r => !r.systems.length || r.systems.includes(systemId))
    .sort((a, b) => (b.systems.length - a.systems.length) || (b.priority - a.priority));
  return candidates[0];
}
