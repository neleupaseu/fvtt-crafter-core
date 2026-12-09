import { MODULE_ID } from "../constants.mjs";
import { isEnabled } from "./registry.mjs";
import { centerPanel, whenReady } from "../ui/overlay.mjs";

/** 처음 사용자 안내: 켜진 기능에 맞춰 버튼 위치와 쓰는 법을 한 장으로 보여 준다. */
const INTRO_VERSION = 1;
const SETTING = "introSeen";

const ITEMS = [
  { f: "safety-cards", icon: "fa-layer-group", title: "왼쪽 아래 '카드'", text: "X카드(익명으로 장면 넘기기), 자리비움, 쉬는시간 요청" },
  { f: ["clue-board", "wiki", "notes"], icon: "fa-book-open", title: "왼쪽 아래 '기록'", text: "단서 보드, 위키, 나만 보는 메모" },
  { f: "connection-status", icon: "fa-signal", title: "신호 아이콘", text: "내 연결 상태와 접속 인원. 마우스를 올리면 모두의 상태" },
  { f: ["chat-style", "typing-indicator", "custom-commands"], icon: "fa-palette", title: "채팅 입력란의 팔레트", text: "이름·글자 색, 입력 중 문구, 나만의 명령어" },
  { f: "command-autocomplete", icon: "fa-terminal", title: "채팅에 / 입력", text: "명령어 후보가 떠요. Tab으로 채우기" },
  { f: "chat-images", icon: "fa-image", title: "채팅에 이미지 붙여넣기", text: "채팅에 올리거나 모두의 화면에 띄우기" },
  { f: "wiki", icon: "fa-book-atlas", title: "밑줄 친 단어", text: "마우스를 올리면 위키 요약, 누르면 위키로 이동" },
  { f: null, icon: "fa-sliders", title: "Ctrl + Shift + K", text: "모든 기능을 켜고 끄는 기능 관리 창" }
];

export function showIntro() {
  const on = x => x === null || (Array.isArray(x) ? x.some(isEnabled) : isEnabled(x));
  const list = ITEMS.filter(i => on(i.f));
  const panel = centerPanel({
    id: "crafter-intro", className: "crafter-intro",
    html: `<i class="fa-solid fa-hand-sparkles crafter-center__icon"></i>
      <h2>이 테이블에서 쓸 수 있는 것들</h2>
      <ul class="crafter-intro__list">${list.map(i => `<li><i class="fa-solid ${i.icon}"></i><div><strong>${i.title}</strong><span>${i.text}</span></div></li>`).join("")}</ul>
      <button type="button" class="is-primary"><i class="fa-solid fa-check"></i> 알겠어요</button>`
  });
  panel.classList.add("is-modal");
  panel.querySelector("button").addEventListener("click", () => {
    panel.remove();
    game.settings.set(MODULE_ID, SETTING, INTRO_VERSION);
  });
}

export const introFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, { scope: "client", config: false, type: Number, default: 0 });
  },
  enable() {
    whenReady(() => {
      if (game.settings.get(MODULE_ID, SETTING) >= INTRO_VERSION) return;
      setTimeout(showIntro, 1500);
    });
  },
  disable() { document.getElementById("crafter-intro")?.remove(); }
};
