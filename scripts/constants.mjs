export const MODULE_ID = "crafter-core";
export const API_VERSION = 1;

/** 다른 모듈이 구독할 수 있는 훅 이름 모음 */
export const HOOKS = Object.freeze({
  /** 코어 API 준비 완료(init 단계). 룰 모듈은 여기서 registerRuleset()을 호출한다. (api) */
  READY: "crafterCore.ready",
  /** 룰셋 등록 직후 (ruleset) */
  RULESET_REGISTERED: "crafterCore.rulesetRegistered",
  /** 판정 직전. false를 반환하면 판정 취소 (request) */
  PRE_CHECK: "crafterCore.preCheck",
  /** 판정 결과 확정 후, 채팅 출력 전 (result) */
  CHECK: "crafterCore.check"
});
