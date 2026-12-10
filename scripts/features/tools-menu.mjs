import { createEntryMenu } from "../ui/dock-menu.mjs";

/** 도크의 '도구' 버튼: 타이머·계산기·채팅 팔레트처럼 진행 중에 잠깐 꺼내 쓰는 도구. 각 기능이 registerToolEntry로 항목을 넣는다. */
const menu = createEntryMenu({
  btnId: "crafter-tools-btn", menuId: "crafter-tools-menu", icon: "fa-solid fa-toolbox", label: "도구", tooltip: "타이머·계산기·채팅 팔레트",
  place: (row, item) => {
    // 순서: 카드 · 기록 · 연출 · 도구
    const after = ["#crafter-stage-btn", "#crafter-records-btn", "#crafter-cards-btn"]
      .map(sel => row.querySelector(sel)?.closest(".crafter-dock__item")).find(Boolean);
    if (after) after.after(item); else row.prepend(item);
  }
});
export const registerToolEntry = menu.register;
export const refreshToolsButton = menu.refresh;
