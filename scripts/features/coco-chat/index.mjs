import { whenReady } from "../../ui/overlay.mjs";
import { on } from "./shared.mjs";
import { decorateMessage, rerenderLog, watchRise } from "./messages.mjs";
import { setupComposer, enableComposer, decorateComposers, removeComposers } from "./composer.mjs";
import { setupTabs, renderTabs, countNew, onChatShown, refreshTabsState } from "./tabs.mjs";
import { setupFormat } from "./format.mjs";
import { onNewMessage, refreshDM, renderLauncher, closeDM } from "./dm.mjs";

/**
 * 코코포리아식 채팅: 메시지 모양 · 입력란 · 채팅 탭 · 귓속말(DM)을 한 기능으로 켜고 끈다.
 * 켜져 있으면 <html>에 crafter-cocochat 클래스가 붙고, 모양은 모두 CSS(--crafter-* 토큰)로 그린다.
 */
const CLS = "crafter-cocochat";

let observer = null;
let queued = false;
function watch() {
  if (observer) return;
  const run = () => { queued = false; if (on()) { decorateComposers(); renderTabs(); renderLauncher(); onChatShown(); } };
  const kick = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  observer = new MutationObserver(records => {
    if (records.every(r => (r.target.nodeType === 1 ? r.target : r.target.parentElement)?.closest?.(".cc-composer, .cc-pop, #cc-dm-launch, .chat-log, .crafter-typing, .crafter-chat-gear"))) return;
    kick();
  });
  observer.observe(document.body, { childList: true });
  for (const sel of ["#sidebar", "#chat-notifications", "#ui-right", "#interface"]) {
    const el = document.querySelector(sel);
    if (el) observer.observe(el, { childList: true, subtree: true });
  }
  for (const h of ["renderChatLog", "renderChatPopout", "renderChatInput", "collapseSidebar", "changeSidebarTab", "renderSidebar"]) Hooks.on(h, kick);
  kick();
}

export const cocoChatFeature = {
  setup() {
    setupTabs();
    setupComposer();
    setupFormat();
    Hooks.on("renderChatMessageHTML", (message, html) => decorateMessage(message, html));
    Hooks.on("createChatMessage", message => { countNew(message); onNewMessage(message); });
    Hooks.on("deleteChatMessage", () => { if (on()) refreshDM(); });
    Hooks.on("updateChatMessage", () => { if (on()) refreshDM(); });
  },
  enable(ctx) {
    ctx.root.classList.add(CLS);
    const later = game.ready;   // 처음 불러올 때는 이미 훅으로 꾸며지니 다시 그리지 않는다
    whenReady(() => {
      watch();
      watchRise();
      enableComposer();
      renderTabs();
      renderLauncher();
      if (later) rerenderLog();
    });
  },
  disable(ctx) {
    ctx.root.classList.remove(CLS);
    whenReady(() => {
      removeComposers();
      refreshTabsState();
      closeDM();
      rerenderLog();
    });
  }
};
