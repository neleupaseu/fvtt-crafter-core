import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { getUserData, setUserData, USER_DATA_CHANGED } from "../net/user-data.mjs";
import { esc, whenReady } from "../ui/overlay.mjs";
import { chatInputRoots, chatInputRoot, chatInput, chatInputBox, splitParagraph } from "../ui/chat-input.mjs";

/**
 * 채팅 도구 묶음
 *  - chat-style      : 이름/글자 색상 (모두에게 보임)
 *  - typing-indicator: 입력 중 표시 + 나만의 묘사 문구
 *  - custom-commands : 나만의 명령어 별칭
 * 채팅 입력란 옆 톱니 버튼 하나로 세 가지 설정을 연다.
 */

const F_STYLE = "chat-style";
const F_TYPING = "typing-indicator";
const F_CMD = "custom-commands";
const CMD_SETTING = "customCommands";
const DEFAULT_TYPING = "{name}님이 입력 중";

export const PRESET_COLORS = [
  "#E8D5B5", "#D4B483", "#C9A66B", "#D98C7A", "#C77D8E", "#B48EAD",
  "#9C89B8", "#7FA7C9", "#6FA8DC", "#6FB3A9", "#8DB580", "#A8B88A",
  "#B5B5A0", "#A0A7B5", "#C8C8C8", "#E6E1D3"
];

const anyChatFeature = () => [F_STYLE, F_TYPING, F_CMD].some(isEnabled);

/* ═══════════════ 채팅 입력란 찾기 ═══════════════ */

// v13 textarea, v14 ProseMirror 입력란 모두 ui/chat-input.mjs가 감싼다

let observer = null;
let scheduled = false;
function watchChatInput() {
  if (observer) return;
  const run = () => { scheduled = false; decorateInputs(); };
  const ours = n => n.nodeType === 1 && (n.closest?.(".crafter-typing, .crafter-chat-gear, .crafter-center, #crafter-dock, #crafter-toasts, .crafter-handout, .cc-chat-tabs, .cc-pop"));
  const kick = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(run); } };
  observer = new MutationObserver(records => {
    if (records.every(r => ours(r.target))) return;
    kick();
  });
  // 화면 전체(보드 드래그, 토큰 HUD 등)를 지켜보면 낭비라서, 채팅 입력란이 생기는 곳만 본다:
  // 사이드바·채팅 알림 영역은 안쪽까지, body는 새 창(팝아웃 채팅)이 붙는지만.
  observer.observe(document.body, { childList: true });
  for (const sel of ["#sidebar", "#chat-notifications", "#ui-right"]) {
    const el = document.querySelector(sel);
    if (el) observer.observe(el, { childList: true, subtree: true });
  }
  for (const h of ["renderChatLog", "renderChatPopout", "renderChatInput", "collapseSidebar", "changeSidebarTab"]) Hooks.on(h, kick);
  decorateInputs();
}

/* 다른 기능이 채팅 버튼 줄에 버튼을 붙일 때 */
const chatBarButtons = [];
export function registerChatBarButton(def) { chatBarButtons.push(def); }
/** 버튼 줄 다시 그리기 (기능을 켜고 끌 때) */
export function refreshChatBar() {
  if (chatBarButtons.some(b => isEnabled(b.feature))) watchChatInput();
  decorateInputs();
}

/** 입력란마다 설정 버튼과 입력 중 표시줄을 붙인다 */
function decorateInputs() {
  for (const root of chatInputRoots()) {
    const box = chatInputBox(root);
    if (!box) continue;
    box.classList.add("crafter-chatbox");
    // v14: 채팅 입력 위 버튼 줄(💾 🗑 자리)에 나란히 넣는다. 그 줄이 없으면 입력칸 오른쪽 위에 띄운다
    // 코코포리아식 입력란이 있으면 그 도구 칸에 넣는다
    const bar = root.closest(".cc-input-panel")?.querySelector(".cc-composer__tools")
      ?? box.querySelector("#chat-controls .control-buttons, .chat-controls .control-buttons, .control-buttons")
      ?? box.parentElement?.querySelector("#chat-controls .control-buttons, .chat-controls .control-buttons")
      ?? root.closest(".chat-popout, #chat, .chat-sidebar, .tab")?.querySelector("#chat-controls .control-buttons, #chat-controls");
    // 입력란 모양이 바뀌면(코코포리아식 켜고 끄기) 예전 자리에 남은 단추는 치운다
    root.closest(".chat-popout, #chat, .chat-sidebar, .tab, #chat-notifications")?.querySelectorAll(".crafter-chat-gear")
      .forEach(b => { if (bar && b.parentElement !== bar && !box.contains(b)) b.remove(); });
    box.querySelectorAll(".crafter-chat-gear").forEach(b => { if (bar && b.parentElement !== bar) b.remove(); });
    const existing = box.querySelector(".crafter-chat-gear:not([id])") ?? bar?.querySelector(".crafter-chat-gear:not([id])");
    // 코코포리아식 입력란에서는 채팅 설정을 ⋮ 메뉴로 옮겼으니 톱니를 만들지 않는다
    const cocoBar = bar?.classList.contains("cc-composer__tools");
    if (cocoBar) existing?.remove();
    if (anyChatFeature() && !existing && !cocoBar) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = bar ? "crafter-chat-gear is-inline ui-control icon" : "crafter-chat-gear";
      btn.setAttribute("aria-label", "채팅 설정");
      btn.dataset.tooltip = "채팅 설정 (색상·입력 중 문구·명령어)";
      btn.innerHTML = `<i class="fa-solid fa-palette"></i>`;
      btn.addEventListener("click", ev => { ev.preventDefault(); openChatSettings(); });
      if (bar) bar.prepend(btn); else box.append(btn);
    } else if (!anyChatFeature() && !cocoBar) {
      existing?.remove();
    }
    // 다른 기능이 등록한 버튼 (채팅 팔레트 등)
    chatBarButtons.forEach((b, i) => {
      const cur = box.querySelector(`#${b.id}`) ?? bar?.querySelector(`#${b.id}`);
      if (!isEnabled(b.feature)) { cur?.remove(); return; }
      if (cur) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = b.id;
      btn.className = bar ? "crafter-chat-gear is-inline ui-control icon" : "crafter-chat-gear";
      if (!bar) btn.style.right = `${6 + 28 * (i + 1)}px`;
      btn.setAttribute("aria-label", b.tooltip);
      btn.dataset.tooltip = b.tooltip;
      btn.innerHTML = `<i class="${b.icon}"></i>`;
      btn.addEventListener("click", ev => { ev.preventDefault(); b.onClick(); });
      const gear = (bar ?? box).querySelector(".crafter-chat-gear:not([id])");
      if (bar) (gear ? gear.after(btn) : bar.prepend(btn)); else box.append(btn);
    });
    if (isEnabled(F_TYPING) && !box.previousElementSibling?.classList.contains("crafter-typing")) {
      const line = document.createElement("div");
      line.className = "crafter-typing";
      line.setAttribute("aria-live", "polite");
      box.before(line);
    } else if (!isEnabled(F_TYPING)) {
      if (box.previousElementSibling?.classList.contains("crafter-typing")) box.previousElementSibling.remove();
    }
  }
  renderTyping();
}

/* ═══════════════ 이름·글자 색상 ═══════════════ */

function applyStyleTo(message, html) {
  const sender = html.querySelector(".message-sender");
  const content = html.querySelector(".message-content");
  if (sender) sender.style.color = "";
  if (content) { content.style.color = ""; content.classList.remove("crafter-text-tint"); content.style.removeProperty("--crafter-msg-text"); }
  if (!isEnabled(F_STYLE)) return;
  const st = getUserData(message.author, "chatStyle") ?? {};
  const o = getFeatureState(F_STYLE).options;
  // 캐릭터로 보낸 메시지는 그 캐릭터에 저장된 이름 색이 먼저(캐릭터를 바꿔도 각자 색 유지)
  const nameColor = actorNameColor(message.speaker?.actor) || st.nameColor;
  if (nameColor && sender && o.applyName) sender.style.color = nameColor;
  // 안쪽 문단(p 등)에 Foundry·시스템이 따로 정한 색이 있어도 덮도록 변수 + 클래스로 칠한다 (주사위·링크는 그대로)
  if (st.textColor && content && o.applyText) {
    content.style.color = st.textColor;
    content.style.setProperty("--crafter-msg-text", st.textColor);
    content.classList.add("crafter-text-tint");
  }
}

/** 이미 표시된 메시지에도 다시 적용 */
function restyleAll() {
  document.querySelectorAll(".chat-message[data-message-id]").forEach(el => {
    const msg = game.messages.get(el.dataset.messageId);
    if (msg) applyStyleTo(msg, el);
  });
}

/* ═══════════════ 입력 중 표시 ═══════════════ */

const typers = new Map();   // userId → { name, char, text, at }
const TYPING_TTL = 6000;
let lastSent = 0;
let sentActive = false;
let typingSweep = null;

function sendTyping(active) {
  if (!isEnabled(F_TYPING)) return;
  const now = Date.now();
  if (active && sentActive && now - lastSent < 2500) return;
  if (!active && !sentActive) return;
  lastSent = now;
  sentActive = active;
  const style = getUserData(game.user, "chatStyle") ?? {};
  emitSocket("typing", {
    userId: game.user.id, active,
    name: game.user.name, char: game.user.character?.name ?? "",
    text: style.typingText || ""
  }, { local: false });
}

function renderTyping() {
  const now = Date.now();
  for (const [id, t] of typers) if (now - t.at > TYPING_TTL || !game.users.get(id)?.active) typers.delete(id);
  const list = [...typers.values()];
  let text = "";
  if (list.length === 1) {
    const t = list[0];
    text = fillTemplate(t.text || DEFAULT_TYPING, t);
  } else if (list.length === 2) {
    text = `${list[0].name}님과 ${list[1].name}님이 입력 중`;
  } else if (list.length >= 3) {
    text = "여러 사람들이 입력 중";
  }
  document.querySelectorAll(".crafter-typing:not(.is-preview)").forEach(line => {
    if (line.dataset.text === text) return;   // 바뀐 게 없으면 DOM을 건드리지 않는다 (MutationObserver 반복 방지)
    line.dataset.text = text;
    line.classList.toggle("is-active", !!text);
    line.innerHTML = text ? `<span>${esc(text)}</span><span class="crafter-typing__dots"><i></i><i></i><i></i></span>` : "";
  });
  if (list.length && !typingSweep) typingSweep = setInterval(renderTyping, 1500);
  if (!list.length && typingSweep) { clearInterval(typingSweep); typingSweep = null; }
}

export function fillTemplate(tpl, { name, char }) {
  return String(tpl).replaceAll("{name}", name ?? "").replaceAll("{char}", char || name || "");
}

/* ═══════════════ 커스텀 명령어 ═══════════════ */

export function getCommands() {
  return (game.settings.get(MODULE_ID, CMD_SETTING) ?? []).filter(c => c?.alias && c?.command);
}

/** "/ㄱ 1d100" → "/roll 1d100" 처럼 맨 앞 별칭만 바꾼다. v14처럼 "<p>…</p>"로 와도 된다 */
export function expandCommand(text) {
  const { pre, body, post } = splitParagraph(text);
  const m = /^(\S+?)((?:\s|&nbsp;)[\s\S]*)?$/.exec(body);
  if (!m) return text;
  const hit = getCommands().find(c => c.alias === m[1]);
  if (!hit) return text;
  const out = `${hit.command}${m[2] ?? ""}`;
  return pre ? (out.includes("\n") ? out : `${pre}${out}${post}`) : out;
}

/* ═══════════════ 이벤트 연결 ═══════════════ */

function onKeyDownCapture(ev) {
  if (!chatInputRoot(ev.target) || ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
  sendTyping(false);
}

function onInput(ev) {
  const input = chatInput(ev.target);
  if (!input) return;
  sendTyping(input.value.trim().length > 0);
}

/** 별칭 바꾸기: 코어가 메시지를 만들기 직전(chatMessage 훅)에 가로채 바꾼 글로 다시 보낸다 */
let expanding = false;
function onChatMessage(chatLog, message) {
  if (expanding || !isEnabled(F_CMD) || typeof message !== "string") return;
  const next = expandCommand(message);
  if (next === message) return;
  const log = chatLog?.processMessage ? chatLog : ui.chat;
  if (!log?.processMessage) return;
  expanding = true;
  Promise.resolve()
    .then(() => log.processMessage(next))
    .catch(err => { console.error("crafter-core | 명령어 별칭", err); ui.notifications.error(`명령어를 보내지 못했어요: ${String(next).slice(0, 80)}`); })
    .finally(() => { expanding = false; });
  return false;
}

let bound = false;
function bindEvents() {
  if (bound) return;
  bound = true;
  window.addEventListener("keydown", onKeyDownCapture, true);   // 코어보다 먼저 별칭을 바꾸기 위해 capture 단계
  document.addEventListener("input", onInput, true);
  document.addEventListener("focusout", ev => { const input = chatInput(ev.target); if (input && !input.value.trim()) sendTyping(false); }, true);
  Hooks.on("chatMessage", onChatMessage);
}

/* ═══════════════ 기능 정의 ═══════════════ */

export const chatStyleFeature = {
  setup() {
    Hooks.on("renderChatMessageHTML", (message, html) => applyStyleTo(message, html));
    Hooks.on(USER_DATA_CHANGED, () => { if (game.ready) restyleAll(); });
    Hooks.on("updateActor", (actor, changes) => {
      if (game.ready && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) { restyleAll(); Hooks.callAll(USER_DATA_CHANGED); }
    });
  },
  enable() { whenReady(() => { bindEvents(); watchChatInput(); decorateInputs(); restyleAll(); }); },
  update() { whenReady(restyleAll); },
  disable() { whenReady(() => { decorateInputs(); restyleAll(); }); }
};

export const typingFeature = {
  setup() {
    onSocket("typing", p => {
      if (p.active) typers.set(p.userId, { ...p, at: Date.now() });
      else typers.delete(p.userId);
      renderTyping();
    });
  },
  enable() { whenReady(() => { bindEvents(); watchChatInput(); decorateInputs(); }); },
  disable() { whenReady(() => { typers.clear(); decorateInputs(); }); }
};

export const commandsFeature = {
  setup() {
    game.settings.register(MODULE_ID, CMD_SETTING, { scope: "client", config: false, type: Array, default: [] });
  },
  enable() { whenReady(() => { bindEvents(); watchChatInput(); decorateInputs(); }); },
  disable() { whenReady(decorateInputs); }
};

/* ═══════════════ 채팅 설정 창 ═══════════════ */

const CORE_COMMANDS = [
  ["/roll, /r", "공개 굴림"], ["/gmroll, /gr", "GM에게만 굴림"], ["/blindroll, /br", "블라인드 굴림"],
  ["/selfroll, /sr", "나만 보는 굴림"], ["/publicroll, /pr", "공개 굴림"], ["/whisper, /w", "귓속말"],
  ["/ic", "캐릭터로 말하기"], ["/ooc", "플레이어로 말하기"], ["/emote, /em, /me", "행동 묘사"]
];

function swatches(target) {
  return `<div class="crafter-swatches" role="listbox" aria-label="프리셋 색상">${PRESET_COLORS.map(c =>
    `<button type="button" class="crafter-swatch" data-target="${target}" data-color="${c}" style="--sw:${c}" title="${c}" aria-label="${c}"></button>`).join("")}</div>`;
}

function colorRow(key, label, value) {
  return `<div class="crafter-colorrow">
    <div class="crafter-colorrow__head"><span>${label}</span>
      <div class="crafter-colorrow__inputs">
        <input type="color" data-picker="${key}" value="${value || "#e6e8ec"}" aria-label="${label} 팔레트">
        <input type="text" name="${key}" value="${esc(value)}" placeholder="기본값" maxlength="7" spellcheck="false" aria-label="${label} 헥스 코드">
        <button type="button" class="crafter-link" data-clear="${key}">기본값</button>
      </div></div>
    ${swatches(key)}</div>`;
}

/** 코코포리아식 입력란의 색 단추가 쓰는 짧은 길: 내 이름·글자 색 읽기/저장 */
export function chatStyleOn() { return isEnabled(F_STYLE); }
export function myChatColors() {
  const st = getUserData(game.user, "chatStyle") ?? {};
  return { nameColor: st.nameColor || "", textColor: st.textColor || "" };
}
/** 캐릭터(액터)에 붙는 이름 색 */
export function actorNameColor(actorId) {
  const c = actorId ? game.actors?.get(actorId)?.getFlag?.(MODULE_ID, "nameColor") : "";
  return /^#[0-9a-f]{6}$/i.test(c ?? "") ? c : "";
}
export async function setActorNameColor(actorId, value) {
  const actor = game.actors?.get(actorId);
  if (!actor?.isOwner) return false;
  const v = /^#[0-9a-f]{6}$/i.test(value ?? "") ? value.toUpperCase() : "";
  if (v) await actor.setFlag(MODULE_ID, "nameColor", v);
  else await actor.unsetFlag(MODULE_ID, "nameColor");
  return true;
}

export async function setMyChatColor(key, value) {
  if (!["nameColor", "textColor"].includes(key)) return;
  const v = /^#[0-9a-f]{6}$/i.test(value ?? "") ? value.toUpperCase() : "";
  const st = getUserData(game.user, "chatStyle") ?? {};
  await setUserData("chatStyle", { ...st, [key]: v });
}

export function openChatSettings() {
  const st = getUserData(game.user, "chatStyle") ?? {};
  const cmds = game.settings.get(MODULE_ID, CMD_SETTING) ?? [];
  const tabs = [
    isEnabled(F_STYLE) && { id: "color", icon: "fa-palette", label: "색상" },
    isEnabled(F_TYPING) && { id: "typing", icon: "fa-keyboard", label: "입력 중 묘사" },
    isEnabled(F_CMD) && { id: "cmd", icon: "fa-terminal", label: "명령어" }
  ].filter(Boolean);
  if (!tabs.length) return;
  const charName = game.user.character?.name ?? "";

  document.getElementById("crafter-chatset")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "crafter-chatset";
  wrap.className = "crafter-center is-dim is-modal";
  wrap.innerHTML = `<form class="crafter-center__panel crafter-form crafter-chatset tone-info" role="dialog" aria-modal="true">
    <header><i class="fa-solid fa-comment-dots"></i><h2>채팅 설정</h2></header>
    <nav class="crafter-subtabs" role="tablist">${tabs.map((t, i) =>
      `<button type="button" role="tab" data-tab="${t.id}" class="${i === 0 ? "is-active" : ""}"><i class="fa-solid ${t.icon}"></i> ${t.label}</button>`).join("")}</nav>

    <section data-pane="color" ${tabs[0].id === "color" ? "" : "hidden"}>
      ${colorRow("nameColor", "캐릭터 이름 색", st.nameColor)}
      ${colorRow("textColor", "채팅 글자 색", st.textColor)}
      <div class="crafter-preview" data-preview>
        <strong data-pv-name>${esc(charName || game.user.name)}</strong>
        <p data-pv-text>"이 문은... 열지 않는 편이 좋겠어."</p>
      </div>
      <p class="crafter-option__hint">색상은 다른 참가자의 화면에도 똑같이 보여요.</p>
    </section>

    <section data-pane="typing" ${tabs[0].id === "typing" ? "" : "hidden"}>
      <label class="crafter-field"><span>입력 중 문구</span>
        <input type="text" name="typingText" value="${esc(st.typingText ?? "")}" maxlength="60" placeholder="${DEFAULT_TYPING}"></label>
      <p class="crafter-option__hint"><code>{name}</code> 내 닉네임, <code>{char}</code> 캐릭터 이름. 예: <em>{char}이(가) 펜을 굴리는 중</em></p>
      <div class="crafter-preview"><div class="crafter-typing is-preview is-active"><span data-pv-typing></span><span class="crafter-typing__dots"><i></i><i></i><i></i></span></div></div>
      <p class="crafter-option__hint">혼자 입력할 때만 이 문구가 보여요. 두 명이 동시에 입력하면 "A님과 B님이 입력 중", 세 명 이상이면 "여러 사람들이 입력 중"으로 바뀌어요.</p>
    </section>

    <section data-pane="cmd" ${tabs[0].id === "cmd" ? "" : "hidden"}>
      <p class="crafter-option__hint">나만 쓰는 명령어예요. 채팅 맨 앞의 별칭을 기본 명령어로 바꿔서 보내요. 원래 명령어도 그대로 쓸 수 있어요.</p>
      <div class="crafter-cmds" data-cmds>${cmds.map(cmdRow).join("")}</div>
      <button type="button" class="crafter-link" data-add-cmd><i class="fa-solid fa-plus"></i> 명령어 추가</button>
      <details class="crafter-cmdref"><summary>기본 명령어 목록</summary>
        <dl>${CORE_COMMANDS.map(([c, d]) => `<dt><code>${c}</code></dt><dd>${d}</dd>`).join("")}</dl></details>
    </section>

    <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary">저장</button></footer>
  </form>`;
  document.body.append(wrap);
  const form = wrap.querySelector("form");

  // 탭
  form.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => {
    form.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("is-active", x === b));
    form.querySelectorAll("[data-pane]").forEach(p => p.hidden = p.dataset.pane !== b.dataset.tab);
  }));

  // 색상: 헥스 입력 ↔ 팔레트 ↔ 프리셋
  const hexOk = v => /^#[0-9a-f]{6}$/i.test(v);
  const withHash = v => { v = (v ?? "").trim(); return v && !v.startsWith("#") ? `#${v}` : v; };
  const preview = () => {
    const n = withHash(form.elements.nameColor?.value), t = withHash(form.elements.textColor?.value);
    const pvn = form.querySelector("[data-pv-name]"), pvt = form.querySelector("[data-pv-text]");
    if (pvn) pvn.style.color = hexOk(n) ? n : "";
    if (pvt) pvt.style.color = hexOk(t) ? t : "";
    form.querySelectorAll(".crafter-swatch").forEach(s =>
      s.classList.toggle("is-on", withHash(form.elements[s.dataset.target]?.value).toUpperCase() === s.dataset.color));
    const tp = form.querySelector("[data-pv-typing]");
    if (tp) tp.textContent = fillTemplate(form.elements.typingText?.value || DEFAULT_TYPING, { name: game.user.name, char: charName });
  };
  const setColor = (key, v) => {
    form.elements[key].value = v;
    if (hexOk(v)) form.querySelector(`[data-picker="${key}"]`).value = v;
    preview();
  };
  form.querySelectorAll("[data-picker]").forEach(p => p.addEventListener("input", () => setColor(p.dataset.picker, p.value.toUpperCase())));
  form.querySelectorAll(".crafter-swatch").forEach(s => s.addEventListener("click", () => setColor(s.dataset.target, s.dataset.color)));
  form.querySelectorAll("[data-clear]").forEach(b => b.addEventListener("click", () => setColor(b.dataset.clear, "")));
  for (const key of ["nameColor", "textColor"]) form.elements[key]?.addEventListener("input", ev => {
    let v = ev.target.value.trim();
    if (v && !v.startsWith("#")) v = `#${v}`;
    if (hexOk(v)) form.querySelector(`[data-picker="${key}"]`).value = v;
    ev.target.classList.toggle("is-invalid", !!v && !hexOk(v));
    preview();
  });
  form.elements.typingText?.addEventListener("input", preview);

  // 명령어 행
  form.querySelector("[data-add-cmd]")?.addEventListener("click", () => {
    form.querySelector("[data-cmds]").insertAdjacentHTML("beforeend", cmdRow({ alias: "/", command: "/roll " }));
  });
  form.querySelector("[data-cmds]")?.addEventListener("click", ev => {
    if (ev.target.closest("[data-del]")) ev.target.closest(".crafter-cmd").remove();
  });

  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = ev => { if (ev.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  form.querySelector("[data-cancel]").addEventListener("click", close);

  form.addEventListener("submit", async ev => {
    ev.preventDefault();
    const norm = v => { v = (v ?? "").trim(); if (v && !v.startsWith("#")) v = `#${v}`; return hexOk(v) ? v.toUpperCase() : ""; };
    const next = {
      ...st,
      nameColor: form.elements.nameColor ? norm(form.elements.nameColor.value) : st.nameColor ?? "",
      textColor: form.elements.textColor ? norm(form.elements.textColor.value) : st.textColor ?? "",
      typingText: form.elements.typingText ? form.elements.typingText.value.trim() : st.typingText ?? ""
    };
    await setUserData("chatStyle", next);

    if (isEnabled(F_CMD)) {
      const rows = [...form.querySelectorAll(".crafter-cmd")].map(r => ({
        alias: r.querySelector("[name=alias]").value.trim(),
        command: r.querySelector("[name=command]").value.trim()
      })).filter(c => /^\/\S+$/.test(c.alias) && c.command.startsWith("/") && c.alias !== c.command.split(/\s/)[0]);
      const unique = [...new Map(rows.map(c => [c.alias, c])).values()];
      await game.settings.set(MODULE_ID, CMD_SETTING, unique);
    }
    ui.notifications.info("채팅 설정을 저장했어요.");
    close();
  });
  preview();
}

function cmdRow(c) {
  return `<div class="crafter-cmd">
    <input type="text" name="alias" value="${esc(c.alias)}" placeholder="/별칭" aria-label="별칭" spellcheck="false">
    <i class="fa-solid fa-arrow-right"></i>
    <input type="text" name="command" value="${esc(c.command)}" placeholder="/roll 1d100" aria-label="바꿀 명령어" spellcheck="false">
    <button type="button" class="crafter-icon-btn" data-del aria-label="삭제"><i class="fa-solid fa-trash"></i></button>
  </div>`;
}
