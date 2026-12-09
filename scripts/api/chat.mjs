import { MODULE_ID } from "../constants.mjs";

export const DEFAULT_CARD_TEMPLATE = `modules/${MODULE_ID}/templates/chat-card.hbs`;

/**
 * 템플릿으로 채팅 카드를 만들어 게시한다.
 * @param {object} data            템플릿에 넘길 데이터
 * @param {object} [options]
 * @param {string} [options.template]
 * @param {object} [options.speaker]
 * @param {Roll[]} [options.rolls]   첨부할 Roll (Dice So Nice! 연동됨)
 * @param {string} [options.mode]   공개 범위: "public" | "self" | "gm" | "blind". 생략 시 사용자가 고른 기본값
 * @param {object} [options.flags]
 */
export async function postChatCard(data, options = {}) {
  const template = options.template ?? DEFAULT_CARD_TEMPLATE;
  const content = await foundry.applications.handlebars.renderTemplate(template, data);
  const messageData = {
    content,
    speaker: options.speaker ?? ChatMessage.getSpeaker(),
    rolls: options.rolls ?? [],
    flags: { [MODULE_ID]: { card: true, ...(options.flags ?? {}) } }
  };
  applyVisibility(messageData, options.mode);
  return ChatMessage.create(messageData);
}

/** v14는 ChatMessage.applyMode, v13은 applyRollMode를 쓴다. */
function applyVisibility(messageData, mode) {
  if (typeof ChatMessage.applyMode === "function") {
    ChatMessage.applyMode(messageData, mode);
  } else {
    ChatMessage.applyRollMode(messageData, mode ?? game.settings.get("core", "rollMode"));
  }
}
