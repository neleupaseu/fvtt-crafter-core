import { getFeatureState } from "./registry.mjs";

const DEFAULT_IMAGES = new Set(["icons/svg/mystery-man.svg", "icons/svg/mystery-man-black.svg"]);

/** 메시지의 화자 이미지를 찾는다. 없으면 null */
export function findPortrait(message, options) {
  const speaker = message.speaker ?? {};
  const actor = ChatMessage.getSpeakerActor(speaker);
  let src = null;
  if (options.source === "token" && speaker.token) {
    const scene = game.scenes.get(speaker.scene);
    src = scene?.tokens.get(speaker.token)?.texture?.src ?? null;
  }
  src ??= actor?.img ?? null;
  if ((!src || DEFAULT_IMAGES.has(src)) && options.userAvatar && !actor) {
    src = message.author?.avatar ?? null;
  }
  if (!src || DEFAULT_IMAGES.has(src)) return null;
  return src;
}

/**
 * 훅은 항상 등록해 두고, 표시 여부는 html 클래스(crafter-chat-portrait)로 결정한다.
 * 그래서 켜고 끌 때 채팅을 다시 그리지 않아도 바로 반영된다.
 */
export function setupChatPortrait() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const { options } = getFeatureState("chat-portrait");
    const src = findPortrait(message, options);
    if (!src) return;
    const header = html.querySelector(".message-header");
    if (!header || header.querySelector(".crafter-portrait")) return;
    const img = document.createElement("img");
    img.className = "crafter-portrait";
    img.src = src;
    img.alt = "";
    img.loading = "lazy";
    header.prepend(img);
  });
}
