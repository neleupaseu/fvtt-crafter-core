import { isEnabled } from "./registry.mjs";
import { getCommands } from "./chat-tools.mjs";
import { esc } from "../ui/overlay.mjs";

/**
 * 명령어 자동완성: 채팅 입력란에서 "/"로 시작하는 첫 단어를 치면 후보 목록을 띄운다.
 * ↑↓로 고르고 Tab(또는 고른 상태에서 Enter)으로 채운다. Esc로 닫는다.
 */
const FEATURE = "command-autocomplete";

export const CORE_COMMANDS = [
  { cmd: "/roll", desc: "공개 굴림", example: "/roll 1d100" },
  { cmd: "/r", desc: "공개 굴림 (짧게)", example: "/r 2d6" },
  { cmd: "/gmroll", desc: "GM에게만 보이는 굴림" },
  { cmd: "/gr", desc: "GM에게만 보이는 굴림 (짧게)" },
  { cmd: "/blindroll", desc: "GM만 결과를 보는 굴림" },
  { cmd: "/br", desc: "블라인드 굴림 (짧게)" },
  { cmd: "/selfroll", desc: "나만 보는 굴림" },
  { cmd: "/sr", desc: "나만 보는 굴림 (짧게)" },
  { cmd: "/publicroll", desc: "공개 굴림" },
  { cmd: "/whisper", desc: "귓속말", example: "/w 이름 내용" },
  { cmd: "/w", desc: "귓속말 (짧게)" },
  { cmd: "/gm", desc: "GM에게 귓속말" },
  { cmd: "/ic", desc: "캐릭터로 말하기" },
  { cmd: "/ooc", desc: "플레이어로 말하기" },
  { cmd: "/emote", desc: "행동 묘사" },
  { cmd: "/me", desc: "행동 묘사 (짧게)" }
];

const isChatInput = el => el instanceof HTMLTextAreaElement && (el.id === "chat-message" || !!el.closest(".chat-form"));

let box = null, items = [], active = -1, input = null;

function candidates(word) {
  const custom = getCommands().map(c => ({ cmd: c.alias, desc: `→ ${c.command}`, mine: true }));
  const all = [...custom, ...CORE_COMMANDS];
  const w = word.toLowerCase();
  return all.filter(c => c.cmd.toLowerCase().startsWith(w) && c.cmd.toLowerCase() !== w).slice(0, 8);
}

function close() { box?.remove(); box = null; items = []; active = -1; }

function open(ta, list) {
  input = ta;
  items = list;
  if (!box) {
    box = document.createElement("div");
    box.className = "crafter-autocomplete";
    box.setAttribute("role", "listbox");
    document.body.append(box);
    box.addEventListener("mousedown", ev => {
      const i = ev.target.closest("[data-i]")?.dataset.i;
      if (i == null) return;
      ev.preventDefault();
      choose(Number(i));
    });
  }
  box.innerHTML = list.map((c, i) => `<div class="crafter-autocomplete__item${i === active ? " is-active" : ""}${c.mine ? " is-mine" : ""}" data-i="${i}" role="option">
    <code>${esc(c.cmd)}</code><span>${esc(c.desc)}</span>${c.mine ? '<em>내 명령어</em>' : ""}</div>`).join("")
    + `<div class="crafter-autocomplete__hint">Tab 채우기 · ↑↓ 고르기 · Esc 닫기</div>`;
  const r = ta.getBoundingClientRect();
  box.style.left = `${r.left}px`;
  box.style.width = `${Math.max(240, r.width)}px`;
  box.style.bottom = `${window.innerHeight - r.top + 6}px`;
}

function choose(i) {
  const c = items[i];
  if (!c || !input) return;
  const rest = input.value.replace(/^\S*/, "");
  input.value = `${c.cmd}${rest.startsWith(" ") ? rest : ` ${rest}`}`.replace(/\s+$/, " ");
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  close();
}

function update(ta) {
  if (!isEnabled(FEATURE)) return close();
  const m = /^(\/\S*)$/.exec(ta.value);
  if (!m) return close();
  const list = candidates(m[1]);
  if (!list.length) return close();
  if (active >= list.length) active = -1;
  open(ta, list);
}

export const autocompleteFeature = {
  setup() {
    document.addEventListener("input", ev => { if (isChatInput(ev.target)) update(ev.target); }, true);
    document.addEventListener("focusout", ev => { if (isChatInput(ev.target)) setTimeout(close, 120); }, true);
    // 코어보다 먼저 키를 받아야 Enter/Tab을 가로챌 수 있다
    window.addEventListener("keydown", ev => {
      if (!box || !isChatInput(ev.target) || ev.isComposing) return;
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
        ev.preventDefault(); ev.stopPropagation();
        active = (active + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        open(ev.target, items);
      } else if (ev.key === "Tab" || (ev.key === "Enter" && active >= 0)) {
        ev.preventDefault(); ev.stopImmediatePropagation();
        choose(active >= 0 ? active : 0);
      } else if (ev.key === "Escape") {
        ev.preventDefault(); ev.stopPropagation();
        close();
      }
    }, true);
  },
  disable() { close(); }
};
