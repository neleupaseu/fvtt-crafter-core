import { on } from "./shared.mjs";

/**
 * 채팅 입력칸의 서식 도구('A')를 기본만 남긴다: 굵게·기울임·밑줄·취소선·링크·서식 지우기.
 * 제목·블록·글꼴·표 같은 펼침 메뉴는 채팅 입력칸에서만 뺀다(일지 편집기 등은 그대로).
 * 코어 ProseMirror 메뉴가 만들어질 때 부르는 훅을 쓰므로, 기능을 켜고 끈 뒤에는 새로고침해야 반영된다.
 */
const isChat = menu => !!menu?.view?.dom?.closest?.("#chat-message, .chat-form prose-mirror, .chat-popout prose-mirror");

const BASIC = [
  ["bold", "굵게 (Ctrl+B)", "fa-bold", "strong"],
  ["italic", "기울임 (Ctrl+I)", "fa-italic", "em"],
  ["underline", "밑줄 (Ctrl+U)", "fa-underline", "underline"],
  ["strikethrough", "취소선", "fa-strikethrough", "strikethrough"]
];

export function setupFormat() {
  Hooks.on("getProseMirrorMenuItems", (menu, items) => {
    if (!on() || !isChat(menu)) return;
    try {
      const toggleMark = foundry.prosemirror?.commands?.toggleMark;
      const marks = menu.schema?.marks ?? {};
      const keep = items.filter(i => i.action === "link" || i.action === "clear-formatting");
      const scope = keep[0]?.scope ?? menu.constructor?._MENU_ITEM_SCOPES?.TEXT;
      const basic = toggleMark ? BASIC.filter(([, , , m]) => marks[m]).map(([action, title, icon, m]) => ({
        action, title, scope, mark: marks[m], icon: `<i class="fa-solid ${icon} fa-fw"></i>`, cmd: toggleMark(marks[m])
      })) : [];
      for (const k of keep) {
        if (k.action === "link") k.title = "링크";
        if (k.action === "clear-formatting") k.title = "서식 지우기";
      }
      items.splice(0, items.length, ...basic, ...keep);
    } catch (err) { console.warn("crafter-core | 채팅 서식 도구 줄이기", err); }
  });
  Hooks.on("getProseMirrorMenuDropDowns", (menu, dropdowns) => {
    if (!on() || !isChat(menu)) return;
    for (const k of Object.keys(dropdowns)) delete dropdowns[k];
  });
}
