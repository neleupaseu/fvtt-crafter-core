import { HOOKS } from "../constants.mjs";
import { getActiveRuleset, getRuleset } from "./rulesets.mjs";
import { postChatCard, DEFAULT_CARD_TEMPLATE } from "./chat.mjs";

/**
 * 공통 판정 진입점. 실제 규칙은 룰셋의 resolveCheck가 처리한다.
 * 룰셋이 없으면 formula를 굴려 합계만 보여준다.
 *
 * @param {object} request
 * @param {string} [request.formula="1d100"]
 * @param {string} [request.label]      판정 이름 (예: "도서관 이용")
 * @param {number} [request.target]     목표값
 * @param {Actor}  [request.actor]
 * @param {string} [request.ruleset]    룰셋 id. 생략 시 현재 활성 룰셋
 * @param {boolean}[request.chat=true]  채팅 카드 출력 여부
 * @param {string} [request.mode]     공개 범위 ("public" | "self" | "gm" | "blind")
 * @returns {Promise<object|null>} 판정 결과
 */
export async function performCheck(request = {}) {
  const req = { formula: "1d100", chat: true, ...request };
  const ruleset = req.ruleset ? getRuleset(req.ruleset) : getActiveRuleset();
  req.rulesetId = ruleset?.id ?? null;

  if (Hooks.call(HOOKS.PRE_CHECK, req) === false) return null;

  let result;
  if (ruleset?.resolveCheck) {
    result = await ruleset.resolveCheck(req);
  } else {
    const roll = await new Roll(req.formula, req.actor?.getRollData?.() ?? {}).evaluate();
    result = { roll, total: roll.total };
  }
  result = { label: req.label, target: req.target, ...result, request: req, ruleset: req.rulesetId };

  Hooks.callAll(HOOKS.CHECK, result);

  if (req.chat) {
    const speaker = req.actor ? ChatMessage.getSpeaker({ actor: req.actor }) : undefined;
    result.message = await postChatCard(result, {
      template: ruleset?.chatTemplate ?? DEFAULT_CARD_TEMPLATE,
      speaker,
      mode: req.mode,
      rolls: result.roll ? [result.roll] : [],
      flags: { check: { ruleset: req.rulesetId, outcome: result.outcome ?? null } }
    });
  }
  return result;
}
