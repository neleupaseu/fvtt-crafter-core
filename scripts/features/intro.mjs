import { MODULE_ID } from "../constants.mjs";
import { isEnabled } from "./registry.mjs";
import { dockSlot, cornerSlot, cleanupDock, whenReady } from "../ui/overlay.mjs";

/**
 * 처음 사용자 튜토리얼: 켜진 기능의 버튼을 하나씩 비추며 쓰는 법을 알려 준다.
 * 처음 접속하면 자동으로 시작하고, 오른쪽 위 ? 버튼이나 기능 관리 > 도구 탭에서 다시 볼 수 있다.
 */
const TOUR_VERSION = 3;
const SETTING = "introSeen";

const STEPS = [
  { title: "어서 오세요!", text: "이 테이블에서 쓸 수 있는 기능을 하나씩 보여 드릴게요. ← → 키로 넘기고, Esc로 언제든 닫을 수 있어요." },
  { f: ["safety-cards", "recap"], sel: "#crafter-cards-btn", title: "진행", text: "X카드(익명으로 장면 넘기기), 자리비움, 쉬는시간, 지난 이야기를 여기서 내요. 불편한 장면은 이유 없이 X카드를 내도 괜찮아요." },
  { f: ["clue-board", "wiki", "notes", "dice-stats"], sel: "#crafter-records-btn", title: "기록", text: "위키, 나만 보는 메모, 주사위 통계를 여기서 열어요. (단서 보드를 켜 두었다면 그것도)" },
  { f: "spotlight", sel: "#crafter-stage-btn", title: "연출", text: "보이스로 대사할 때 내 캐릭터를 화면에 크게 띄워요. 내 토큰을 Alt+클릭하거나 Alt+V를 눌러도 돼요. 한 번 더 하면 내려가요." },
  { f: "board", sel: "#crafter-board-btn", title: "수사 보드", text: "모두가 함께 쓰는 코르크 보드예요. 메모·사진·서류를 붙이고 압정과 실로 이어요. 보드 왼쪽 아래 ? 버튼에 자세한 안내가 있어요. (Alt+B)" },
  { f: "timer", sel: "#crafter-tools-btn", title: "도구", text: "타이머 같은 진행 도구를 여기서 꺼내요. 진행 중인 타이머는 도크 위에 작게 떠요." },
  { f: "recap", sel: "#crafter-adv-chip", optional: true, title: "어드밴티지", text: "지난 이야기를 재생하면 받는 보상이에요. 눌러서 쓰면 채팅에 기록돼요." },
  { f: "connection-status", sel: "#crafter-conn", title: "접속 상태", text: "오른쪽 위에 내 지연 시간과 접속 인원이 보여요. 마우스를 올리면 모두의 상태가 보여요." },
  { f: ["chat-style", "typing-indicator", "custom-commands"], sel: ".crafter-chat-gear", title: "채팅 꾸미기", text: "이름·글자 색, '입력 중' 문구, 나만의 명령어를 정해요." },
  { f: "command-autocomplete", sel: "#chat-message, .chat-form textarea", title: "채팅 입력란", text: "/를 치면 명령어 후보가 떠요. 이미지를 붙여 넣으면 채팅이나 모두의 화면에 올릴 수 있어요." },
  { f: "wiki", title: "밑줄 친 단어", text: "채팅에 위키 용어가 나오면 밑줄이 생겨요. 마우스를 올리면 요약, 누르면 위키가 열려요." },
  { f: "diag-button", sel: "#crafter-diag-btn", title: "자가 진단", text: "오른쪽 위 청진기 버튼이에요. 뭔가 이상하면 눌러 보세요. 결과 파일을 받아 개발자에게 전달하면 돼요." },
  { f: "intro", sel: "#crafter-help-btn", title: "다시 보기", text: "이 안내는 오른쪽 위 ? 버튼으로 언제든 다시 볼 수 있어요. 모든 기능은 Ctrl+Shift+K(기능 관리)에서 켜고 꺼요." }
];

const visible = el => { const r = el?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0; };
const on = f => f == null || (Array.isArray(f) ? f.some(isEnabled) : isEnabled(f));

let state = null;

/** 튜토리얼 시작 (외부 공개용) */
export function showIntro() {
  endTour(false);
  // 대상이 화면에 없으면 가운데에 설명만 띄운다. optional 단계는 대상이 없으면 건너뛴다.
  const list = STEPS.filter(s => on(s.f) && !(s.optional && !visible(document.querySelector(s.sel))));
  const el = document.createElement("div");
  el.id = "crafter-tour";
  el.innerHTML = `<div class="crafter-tour__hole"></div>
    <div class="crafter-tour__bubble" role="dialog" aria-live="polite">
      <div class="crafter-tour__count"></div><h3></h3><p></p>
      <footer><button type="button" data-skip>건너뛰기</button><span></span>
        <button type="button" data-prev aria-label="이전" data-tooltip="이전"><i class="fa-solid fa-chevron-left"></i></button>
        <button type="button" data-next class="is-primary"></button></footer>
    </div>`;
  document.body.append(el);
  state = { el, list, i: 0 };
  el.querySelector("[data-skip]").addEventListener("click", () => endTour(true));
  el.querySelector("[data-prev]").addEventListener("click", () => go(-1));
  el.querySelector("[data-next]").addEventListener("click", () => go(1));
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", place);
  render();
}

function onKey(ev) {
  if (!state) return;
  // 다른 입력칸·창에서 누른 키는 그쪽 몫: 투어 말풍선이나 빈 화면에 초점이 있을 때만 받는다
  const t = ev.target;
  const free = t === document.body || t === document.documentElement || state.el.contains(t);
  if (!free) return;
  if (ev.key === "Escape") { ev.stopPropagation(); endTour(true); }
  else if (ev.key === "ArrowRight" || ev.key === "Enter") { ev.preventDefault(); go(1); }
  else if (ev.key === "ArrowLeft") { ev.preventDefault(); go(-1); }
}

function go(d) {
  const n = state.i + d;
  if (n >= state.list.length) return endTour(true);
  state.i = Math.max(0, n);
  render();
}

function render() {
  const { el, list, i } = state;
  const s = list[i];
  el.querySelector("h3").textContent = s.title;
  el.querySelector("p").textContent = s.text;
  el.querySelector(".crafter-tour__count").textContent = `${i + 1} / ${list.length}`;
  el.querySelector("[data-prev]").hidden = i === 0;
  el.querySelector("[data-next]").innerHTML = i === list.length - 1 ? `<i class="fa-solid fa-check"></i> 시작하기` : `다음 <i class="fa-solid fa-chevron-right"></i>`;
  place();
}

function place() {
  if (!state) return;
  const { el, list, i } = state;
  const s = list[i];
  const target = s.sel ? document.querySelector(s.sel) : null;
  const hole = el.querySelector(".crafter-tour__hole");
  const bubble = el.querySelector(".crafter-tour__bubble");
  if (!visible(target)) {
    el.classList.add("is-centered");
    hole.removeAttribute("style");
    bubble.removeAttribute("style");
    return;
  }
  el.classList.remove("is-centered");
  const r = target.getBoundingClientRect();
  const pad = 6;
  Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  const bw = 320;
  const left = Math.min(window.innerWidth - bw - 12, Math.max(12, r.left + r.width / 2 - bw / 2));
  const below = r.top < window.innerHeight / 2;
  Object.assign(bubble.style, below
    ? { left: `${left}px`, top: `${r.bottom + 14}px`, bottom: "auto" }
    : { left: `${left}px`, bottom: `${window.innerHeight - r.top + 14}px`, top: "auto" });
}

function endTour(markSeen) {
  if (!state) return;
  state.el.remove();
  state = null;
  document.removeEventListener("keydown", onKey, true);
  window.removeEventListener("resize", place);
  if (markSeen) game.settings.set(MODULE_ID, SETTING, TOUR_VERSION);
}

function mountHelp() {
  if (document.getElementById("crafter-help-btn")) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-help-btn" class="crafter-dock-btn is-icon" data-tooltip="사용 안내 다시 보기" aria-label="사용 안내"><i class="fa-solid fa-circle-question"></i></button>`;
  cornerSlot().append(item);
  item.querySelector("button").addEventListener("click", showIntro);
}

export const introFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, { scope: "client", config: false, type: Number, default: 0 });
  },
  enable() {
    whenReady(() => {
      mountHelp();
      if (game.settings.get(MODULE_ID, SETTING) >= TOUR_VERSION) return;
      setTimeout(showIntro, 2000);
    });
  },
  disable() {
    endTour(false);
    document.getElementById("crafter-help-btn")?.closest(".crafter-dock__item")?.remove();
    cleanupDock();
  }
};
