import { createEntryMenu } from "../ui/dock-menu.mjs";

/** 도크의 '기록' 버튼: 위키, 메모, 주사위 통계 등을 한곳에서 연다. 각 기능이 registerRecordEntry로 항목을 넣는다. */
const menu = createEntryMenu({
  btnId: "crafter-records-btn", menuId: "crafter-records-menu", icon: "fa-solid fa-book-open", label: "기록", tooltip: "위키·메모·주사위 통계",
  place: (row, item) => {
    const cards = row.querySelector("#crafter-cards-btn")?.closest(".crafter-dock__item");
    const stage = row.querySelector("#crafter-stage-btn")?.closest(".crafter-dock__item");
    if (stage) stage.before(item); else if (cards) cards.after(item); else row.prepend(item);
  }
});
export const registerRecordEntry = menu.register;
export const refreshRecordsButton = menu.refresh;
