import { MODULE_ID } from "../../constants.mjs";
import { esc, confirmBox } from "../../ui/overlay.mjs";
import { chatInput } from "../../ui/chat-input.mjs";
import { refreshChatBar, openChatSettings, chatStyleOn, myChatColors, setMyChatColor, actorNameColor, setActorNameColor, PRESET_COLORS } from "../chat-tools.mjs";
import { USER_DATA_CHANGED } from "../../net/user-data.mjs";
import { on, letterAvatar, imgAvatar, usableImg, userColor, loadLocal, saveLocal, popover, closePopover } from "./shared.mjs";
import { createTabBar, activeTab } from "./tabs.mjs";

/**
 * 입력란 (코코포리아식)
 *   [탭 줄]
 *   [프사] [이름 칸        ] [팔레트][배경색(GM)][서식][⋮]
 *   [메시지 입력                           (전송)]
 * - 프사를 누르면 내가 가진 캐릭터 목록(장면에 꺼내져 있으면 '활성화 상태')
 * - 이름은 직접 입력. 캐릭터 이름과 같으면 그 캐릭터로, 아니면 그 이름으로 보낸다
 * - 공개 범위 고르기는 없앴다(항상 공개). /gr 같은 명령어는 그대로 된다
 */

const BG_COLORS = ["#5a2a33", "#2a3a5a", "#2c4a36", "#4a3a1e", "#3a2a4a", "#111111", "#e8dcc8"];

let who = loadLocal("chatWho", null);   // { actorId?, name }
let pendingBg = null;
let pending = null;                     // 입력란에서 막 보낸 메시지에 붙일 것 { speaker, bg, at }

/* ───────── 누가 말하나 ───────── */

function candidates() {
  const owned = game.actors?.filter(a => a.isOwner) ?? [];
  const isActive = a => (a.getActiveTokens?.(true)?.length ?? 0) > 0;
  let list = owned;
  // GM은 모든 캐릭터를 갖고 있으니: 장면에 있는 캐릭터 + 플레이어 캐릭터가 아닌 것(NPC) 위주로
  if (game.user.isGM) list = owned.filter(a => isActive(a) || !a.hasPlayerOwner);
  return list.map(a => ({ actor: a, active: isActive(a) }))
    .sort((x, y) => (y.active - x.active) || x.actor.name.localeCompare(y.actor.name, "ko"))
    .slice(0, 80);
}

function defaultWho() {
  const tok = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  const a = tok ?? game.user.character;
  return a ? { actorId: a.id, name: a.name } : { name: game.user.name };
}

export function currentWho() {
  if (!who?.name) who = defaultWho();
  if (who.actorId && !game.actors?.get(who.actorId)) who = { name: who.name };
  return who;
}

function setWho(next) {
  who = next;
  saveLocal("chatWho", who);
  renderWho();
  renderColors();
}

/** 이름이 캐릭터 이름과 같으면 그 캐릭터로 */
function matchName(name) {
  const n = name.trim().toLocaleLowerCase();
  if (!n) return null;
  const pool = game.user.isGM ? (game.actors?.contents ?? []) : (game.actors?.filter(a => a.isOwner) ?? []);
  return pool.find(a => a.name.trim().toLocaleLowerCase() === n) ?? null;
}

function avatarHTML(w) {
  const actor = w.actorId ? game.actors.get(w.actorId) : null;
  const src = actor ? (usableImg(actor.img) ? actor.img : actor.prototypeToken?.texture?.src) : null;
  return usableImg(src) ? imgAvatar(src, "cc-avatar") : letterAvatar(w.name, actor ? null : userColor(game.user));
}

/** 지금 입력란에서 보낼 화자 */
export function speakerForSend() {
  const w = currentWho();
  const actor = w.actorId ? game.actors.get(w.actorId) : null;
  if (actor) {
    const token = actor.getActiveTokens?.(true)?.[0]?.document ?? null;
    return ChatMessage.getSpeaker({ actor, token });
  }
  return { scene: globalThis.canvas?.scene?.id ?? null, actor: null, token: null, alias: w.name || game.user.name };
}

function renderWho() {
  const w = currentWho();
  for (const el of document.querySelectorAll(".cc-composer")) {
    const pfp = el.querySelector(".cc-composer__pfp");
    if (pfp) pfp.innerHTML = avatarHTML(w);
    const input = el.querySelector(".cc-composer__name");
    if (input && document.activeElement !== input) input.value = w.name ?? "";
  }
}

function openWhoList(anchor) {
  const list = candidates();
  const w = currentWho();
  const rows = list.map(({ actor, active }) => {
    const src = usableImg(actor.img) ? actor.img : actor.prototypeToken?.texture?.src;
    return `<button type="button" class="cc-who${actor.id === w.actorId ? " is-on" : ""}${active ? "" : " is-off"}" data-actor="${actor.id}" role="menuitem">
      ${usableImg(src) ? imgAvatar(src, "cc-avatar is-round") : letterAvatar(actor.name, null, "cc-avatar is-round")}
      <span class="cc-who__text"><b>${esc(actor.name)}</b><small class="${active ? "is-active" : ""}">${active ? "● 활성화 상태" : "비활성화 상태"}</small></span></button>`;
  }).join("");
  const pop = popover(anchor, `<div class="cc-who-list">${rows || `<p class="cc-muted">가진 캐릭터가 없어요. 이름 칸에 직접 써서 보낼 수 있어요.</p>`}</div>
    <button type="button" class="cc-who cc-who--user" data-user role="menuitem">${letterAvatar(game.user.name, userColor(game.user), "cc-avatar is-round")}
      <span class="cc-who__text"><b>${esc(game.user.name)}</b><small>플레이어 이름으로</small></span></button>`, { className: "cc-who-pop" });
  pop.el.querySelector(".cc-who.is-on, .cc-who")?.focus();
  pop.el.addEventListener("click", ev => {
    const b = ev.target.closest(".cc-who");
    if (!b) return;
    if (b.dataset.user != null) setWho({ name: game.user.name });
    else {
      const a = game.actors.get(b.dataset.actor);
      if (a) setWho({ actorId: a.id, name: a.name });
    }
    closePopover();
  });
  pop.el.addEventListener("keydown", ev => {
    if (!["ArrowDown", "ArrowUp"].includes(ev.key)) return;
    ev.preventDefault();
    const items = [...pop.el.querySelectorAll(".cc-who")];
    const i = items.indexOf(document.activeElement);
    items[(i + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  });
}

/* ───────── GM 배경색 ───────── */

function renderBg() {
  for (const b of document.querySelectorAll(".cc-composer [data-cc-bg]")) {
    b.classList.toggle("is-on", !!pendingBg);
    b.querySelector(".cc-swatch").style.setProperty("--cc-sw", pendingBg ?? "transparent");
    b.setAttribute("aria-pressed", String(!!pendingBg));
    b.setAttribute("aria-label", pendingBg ? `배경색 ${pendingBg} (다음 메시지)` : "배경색");
  }
}

/* ───────── 내 이름·글자 색 (채팅 꾸미기 기능과 같은 값) ───────── */

const COLOR_LABEL = { nameColor: "캐릭터 이름 색", textColor: "채팅 글자 색" };

/** 이름 색: 지금 고른 캐릭터가 있으면 그 캐릭터 색, 없으면 내(플레이어) 이름 색 */
function currentColor(key) {
  if (key === "nameColor") {
    const w = currentWho();
    if (w.actorId) return actorNameColor(w.actorId);
  }
  return myChatColors()[key] || "";
}

export function renderColors() {
  const on = chatStyleOn();
  for (const b of document.querySelectorAll(".cc-composer [data-cc-color]")) {
    b.hidden = !on;
    const c = on ? currentColor(b.dataset.ccColor) : "";
    b.classList.toggle("is-on", !!c);
    b.querySelector(".cc-swatch").style.setProperty("--cc-sw", c || "transparent");
    b.setAttribute("aria-label", `${COLOR_LABEL[b.dataset.ccColor]}${c ? ` ${c}` : " (기본값)"}`);
  }
  document.querySelectorAll(".cc-composer__sep").forEach(x => { x.hidden = !on; });
  // 이름 칸 글자도 그 색으로 미리 보여 준다
  const nc = on ? currentColor("nameColor") : "";
  document.querySelectorAll(".cc-composer__name").forEach(i => { i.style.color = nc; });
}

function openColorPicker(anchor, key) {
  const cur = currentColor(key);
  const w = currentWho();
  const forActor = key === "nameColor" && w.actorId ? game.actors.get(w.actorId) : null;
  const title = forActor ? `${COLOR_LABEL[key]} · ${esc(forActor.name)}` : COLOR_LABEL[key];
  const note = forActor ? (forActor.isOwner ? "이 캐릭터에 저장돼요. 다른 캐릭터로 바꿔도 각자 색이 유지돼요." : "이 캐릭터의 소유자가 아니라 바꿀 수 없어요.")
    : "다른 참가자 화면에도 이 색으로 보여요.";
  const pop = popover(anchor, `<div class="cc-pop__title">${title}</div>
    <div class="cc-swatches">
      <button type="button" class="cc-swatch-btn${cur ? "" : " is-on"}" data-color="" aria-label="기본값" data-tooltip="기본값"><span class="cc-swatch is-none"></span></button>
      ${PRESET_COLORS.map(c => `<button type="button" class="cc-swatch-btn${cur.toUpperCase() === c.toUpperCase() ? " is-on" : ""}" data-color="${c}" aria-label="${c}"><span class="cc-swatch" style="--cc-sw:${c}"></span></button>`).join("")}
      <label class="cc-swatch-btn" aria-label="직접 고르기" data-tooltip="직접 고르기"><input type="color" value="${cur || "#e6e8ec"}"></label>
    </div>
    <div class="cc-muted">${note}</div>`, { className: "cc-bg-pop" });
  const pick = async c => {
    closePopover();
    if (forActor) await setActorNameColor(forActor.id, c);
    else await setMyChatColor(key, c);
    renderColors();
  };
  pop.el.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-color]");
    if (b) pick(b.dataset.color);
  });
  pop.el.querySelector("input[type=color]").addEventListener("change", ev => pick(ev.target.value));
}

function openBgPicker(anchor) {
  const pop = popover(anchor, `<div class="cc-pop__title">배경색 (GM 전용)</div>
    <div class="cc-swatches">
      <button type="button" class="cc-swatch-btn${pendingBg ? "" : " is-on"}" data-color="" aria-label="배경색 없음"><span class="cc-swatch is-none"></span></button>
      ${BG_COLORS.map(c => `<button type="button" class="cc-swatch-btn${pendingBg === c ? " is-on" : ""}" data-color="${c}" aria-label="${c}"><span class="cc-swatch" style="--cc-sw:${c}"></span></button>`).join("")}
      <label class="cc-swatch-btn" aria-label="직접 고르기" data-tooltip="직접 고르기"><input type="color" value="${pendingBg ?? "#5a2a33"}"></label>
    </div>
    <div class="cc-muted">다음에 보내는 메시지 하나에만 적용돼요.</div>`, { className: "cc-bg-pop" });
  const pick = c => { pendingBg = c || null; renderBg(); closePopover(); };
  pop.el.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-color]");
    if (b) pick(b.dataset.color);
  });
  pop.el.querySelector("input[type=color]").addEventListener("change", ev => pick(ev.target.value));
}

/* ───────── ⋮ 메뉴 ───────── */

function openMore(anchor) {
  const pop = popover(anchor, `
    <button type="button" data-do="export"><i class="fa-solid fa-floppy-disk"></i>채팅 기록 저장</button>
    <button type="button" data-do="settings"><i class="fa-solid fa-palette"></i>채팅 설정 (색상·입력 중·명령어)</button>
    ${game.user.isGM ? `<button type="button" data-do="clear" class="is-danger"><i class="fa-solid fa-trash"></i>채팅 전체 지우기</button>` : ""}`, { className: "cc-menu" });
  pop.el.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-do]");
    if (!b) return;
    closePopover();
    if (b.dataset.do === "export") {
      if (typeof game.messages?.export === "function") game.messages.export();
      else ui.chat?.export?.();
    } else if (b.dataset.do === "settings") openChatSettings();
    else if (b.dataset.do === "clear") {
      const ok = await confirmBox({ title: "채팅 전체 지우기", icon: "fa-solid fa-trash", danger: true, confirmLabel: "모두 지우기",
        text: "모든 채팅 메시지를 지울까요?", hint: "되돌릴 수 없어요. 먼저 '채팅 기록 저장'으로 저장해 두면 좋아요." });
      if (!ok) return;
      if (typeof game.messages?.flush === "function") await game.messages.flush();
      else await ChatMessage.implementation.deleteDocuments([], { deleteAll: true });
    }
  });
}

/* ───────── 보내기 ───────── */

function send(root) {
  const input = chatInput(root);
  const text = input?.value?.trim();
  if (!text) return input?.focus();
  const log = ui.chat;
  if (!log?.processMessage) return;
  markSend();
  input.value = "";
  Promise.resolve(log.processMessage(text)).catch(err => {
    console.error("crafter-core | 채팅 보내기", err);
    input.value = text;
    ui.notifications?.error("메시지를 보내지 못했어요.");
  });
  input.focus();
}

/** 코어가 입력란 글로 메시지를 만들기 직전: 화자·배경색을 기억해 둔다 */
function onChatMessage() {
  if (!on()) return;
  pending = { speaker: speakerForSend(), bg: game.user.isGM ? pendingBg : null, at: Date.now() };
}

/**
 * 입력칸에서 보내는 순간(Enter·전송)을 따로 기억한다. v14·다른 모듈 조합에서 chatMessage 훅이 불리지 않거나
 * 먼저 끊겨도, 만들어지기 직전(preCreate)에 고른 캐릭터·이름을 붙일 수 있게.
 */
let sendMark = 0;
function markSend() { if (on()) sendMark = Date.now(); }
function onInputKey(ev) {
  if (ev.key !== "Enter" || ev.shiftKey || ev.isComposing) return;
  if (ev.target?.closest?.("#chat-message")) markSend();
}

/** 만들어지기 직전에 붙인다 (내 메시지만) */
export function onPreCreate(doc, data, options, userId) {
  if (!on() || userId !== game.user.id) return;
  const upd = {};
  const flags = doc.flags?.[MODULE_ID] ?? {};
  if (!flags.tab) upd[`flags.${MODULE_ID}.tab`] = activeTab();
  const now = Date.now();
  const fresh = (pending && now - pending.at < 4000) || now - sendMark < 4000;
  // 시스템(CoC7 시트 등)이 따로 정한 캐릭터로 보낸 것은 건드리지 않는다: 기본 화자일 때만 바꾼다
  const def = ChatMessage.getSpeaker?.() ?? {};
  const isDefault = !doc.speaker?.actor || doc.speaker.actor === def.actor;
  if (fresh && !flags.dm && isDefault) {
    upd.speaker = pending?.speaker ?? speakerForSend();
    const bg = pending ? pending.bg : (game.user.isGM ? pendingBg : null);
    if (bg) { upd[`flags.${MODULE_ID}.bg`] = bg; pendingBg = null; renderBg(); }
    pending = null;
    sendMark = 0;
  }
  if (Object.keys(upd).length) doc.updateSource(upd);
}

/* ───────── 입력란 꾸미기 ───────── */

const inputEl = () => document.getElementById("chat-message");

function build() {
  const wrap = document.createElement("div");
  wrap.className = "cc-composer cc-input-panel cc-ui";
  wrap.append(createTabBar());
  const row = document.createElement("div");
  row.className = "cc-composer__row";
  row.innerHTML = `<button type="button" class="cc-composer__pfp" aria-label="캐릭터 고르기" data-tooltip="캐릭터 고르기"></button>
    <input type="text" class="cc-composer__name" maxlength="60" placeholder="이름" aria-label="보내는 이름" spellcheck="false">
    <div class="cc-composer__tools"></div>`;
  wrap.append(row);
  const tools = row.querySelector(".cc-composer__tools");
  // 코코포리아 비율: [프사][이름 ────][팔레트 ⋮] / [배경색 서식 …… 전송] / [넓은 입력칸]
  const tail = document.createElement("div");
  tail.className = "cc-composer__tail";
  tail.innerHTML = `<button type="button" class="cc-tool" data-cc-more aria-label="더 보기" data-tooltip="채팅 기록 저장·설정·지우기"><i class="fa-solid fa-ellipsis-vertical"></i></button>`;
  tools.after(tail);

  const actions = document.createElement("div");
  actions.className = "cc-composer__actions";
  actions.innerHTML = `<div class="cc-composer__opts">${game.user.isGM ? `<button type="button" class="cc-tool" data-cc-bg aria-label="배경색" data-tooltip="배경색 (GM 전용, 다음 메시지 하나)" aria-pressed="false"><i class="fa-solid fa-fill-drip"></i><span class="cc-swatch"></span></button>` : ""}
    <button type="button" class="cc-tool" data-cc-format aria-label="서식 도구" data-tooltip="서식 도구 보이기/숨기기" aria-pressed="false"><i class="fa-solid fa-font"></i></button>
    <span class="cc-composer__sep" aria-hidden="true"></span>
    <button type="button" class="cc-tool" data-cc-color="nameColor" aria-label="캐릭터 이름 색" data-tooltip="캐릭터 이름 색"><i class="fa-solid fa-user-tag"></i><span class="cc-swatch"></span></button>
    <button type="button" class="cc-tool" data-cc-color="textColor" aria-label="채팅 글자 색" data-tooltip="채팅 글자 색"><i class="fa-solid fa-paintbrush"></i><span class="cc-swatch"></span></button></div>`;
  const sendBtn = document.createElement("button");
  sendBtn.type = "button";
  sendBtn.className = "cc-composer__send";
  sendBtn.setAttribute("aria-label", "전송");
  sendBtn.innerHTML = `<i class="fa-solid fa-paper-plane"></i><span>전송</span>`;
  sendBtn.addEventListener("click", ev => { ev.preventDefault(); const r = inputEl(); if (r) send(r); });
  actions.append(sendBtn);
  wrap.append(actions);

  const slot = document.createElement("div");
  slot.className = "cc-input-slot";
  const ph = document.createElement("span");
  ph.className = "cc-input-ph";
  ph.setAttribute("aria-hidden", "true");
  ph.textContent = "메시지를 입력";
  slot.append(ph);
  wrap.append(slot);

  const pfp = row.querySelector(".cc-composer__pfp");
  pfp.addEventListener("click", ev => { ev.preventDefault(); openWhoList(pfp); });
  const name = row.querySelector(".cc-composer__name");
  const commit = () => {
    const v = name.value.trim();
    if (!v) { name.value = currentWho().name ?? ""; return; }
    const a = matchName(v);
    setWho(a ? { actorId: a.id, name: a.name } : { name: v });
  };
  name.addEventListener("input", () => {
    const a = matchName(name.value);
    pfp.innerHTML = avatarHTML(a ? { actorId: a.id, name: a.name } : { name: name.value || "?" });
  });
  name.addEventListener("change", commit);
  name.addEventListener("blur", commit);
  name.addEventListener("keydown", ev => {
    ev.stopPropagation();
    if (ev.key === "Enter") { ev.preventDefault(); commit(); const r = inputEl(); if (r) chatInput(r)?.focus(); }
  });
  const onTool = ev => {
    const b = ev.target.closest("button.cc-tool");
    if (!b) return;
    ev.preventDefault();
    if (b.dataset.ccColor) openColorPicker(b, b.dataset.ccColor);
    else if (b.hasAttribute("data-cc-bg")) openBgPicker(b);
    else if (b.hasAttribute("data-cc-more")) openMore(b);
    else if (b.hasAttribute("data-cc-format")) {
      const show = document.documentElement.classList.toggle("cc-show-format");
      saveLocal("chatFormat", show);
      document.querySelectorAll("[data-cc-format]").forEach(x => x.setAttribute("aria-pressed", String(show)));
    }
  };
  tail.addEventListener("click", onTool);
  actions.addEventListener("click", onTool);
  return wrap;
}

/*
 * v14는 사이드바를 접고 펼 때 입력란(#chat-message)을 .chat-form ↔ #chat-notifications 사이로 옮긴다.
 * 우리 입력 패널(탭·프사·이름·도구·전송)이 입력란을 감싸 함께 다니도록, 입력란이 패널 밖으로 나가면
 * 패널을 그 자리로 옮기고 입력란을 다시 안에 넣는다.
 */
let panel = null;

export function decorateComposers() {
  if (!on()) return removeComposers();
  const cm = inputEl();
  if (!cm) return;
  let added = false;
  if (!panel) { panel = build(); added = true; }
  const slot = panel.querySelector(".cc-input-slot");
  if (cm.parentElement !== slot) {
    cm.replaceWith(panel);
    slot.prepend(cm);
    added = true;
  }
  watchEmpty(slot, cm);
  document.querySelectorAll(".cc-composer-host").forEach(n => { if (n !== panel.parentElement) n.classList.remove("cc-composer-host"); });
  panel.parentElement?.classList.add("cc-composer-host");
  if (added) {
    renderWho();
    renderBg();
    renderColors();
    document.querySelectorAll("[data-cc-format]").forEach(x => x.setAttribute("aria-pressed", String(document.documentElement.classList.contains("cc-show-format"))));
    refreshChatBar();
  }
  fitEdge();
}

/**
 * 안내 문구는 우리가 그린다(코어 안내 문구는 가운데·기울임이라 숨김). 입력칸이 비었는지 보고 켜고 끈다.
 */
function watchEmpty(slot, cm) {
  const content = cm.querySelector(".editor-content, .ProseMirror");
  const ph = slot.querySelector(".cc-input-ph");
  // 안내 문구는 슬롯에 둔다(코어가 편집기 안쪽을 다시 만들면 그 안에 넣은 것은 사라진다). 위치만 글 칸 왼쪽 위에 맞춘다
  if (ph && ph.parentElement !== slot) slot.prepend(ph);
  const place = () => {
    const box = cm.querySelector(".editor-container") ?? cm;
    if (!ph || !box.isConnected) return;
    const top = box.getBoundingClientRect().top - slot.getBoundingClientRect().top;
    ph.style.top = `${Math.max(0, Math.round(top)) + 8}px`;
  };
  const check = () => {
    const c = cm.querySelector(".editor-content, .ProseMirror");
    // 코어 안내 문구가 편집 불가 조각(위젯)으로 글 칸 안에 들어오는 판이 있다 — 숨기고, 빈칸 판정에서 뺀다
    let widgetText = "";
    c?.querySelectorAll('[contenteditable="false"], [class*="placeholder" i]').forEach(w => {
      if (w.closest("img, a, .content-link")) return;
      widgetText += w.textContent;
      w.classList.add("cc-core-ph");
    });
    const text = (c?.textContent ?? "").replace(widgetText, "").replace(/[\s\u200b]+/g, "");
    const empty = !c || (!text && !c.querySelector("img, hr, li, table"));
    slot.classList.toggle("is-empty", empty && !slot._ccComposing);
    place();
  };
  if (!cm._ccShapeWatch) {
    cm._ccShapeWatch = new MutationObserver(() => {
      const c = cm.querySelector(".editor-content, .ProseMirror");
      if (c && !c._ccEmptyWatch) watchEmpty(slot, cm); else check();
    });
    cm._ccShapeWatch.observe(cm, { childList: true });
    cm.querySelector(".editor-container") && cm._ccShapeWatch.observe(cm.querySelector(".editor-container"), { childList: true });
    new ResizeObserver(() => place()).observe(cm);
  }
  if (!content || content._ccEmptyWatch) return check();
  content._ccEmptyWatch = new MutationObserver(check);
  content._ccEmptyWatch.observe(content, { childList: true, subtree: true, characterData: true });
  // 한글 조합 중에는 글자가 DOM에 늦게 들어오므로 조합이 시작되면 바로 숨긴다
  content.addEventListener("compositionstart", () => { slot._ccComposing = true; check(); });
  content.addEventListener("compositionend", () => { slot._ccComposing = false; check(); });
  content.addEventListener("input", check);
  check();
}

/**
 * 접힌 사이드바: 코어는 새 메시지 칸을 사이드바 탭 줄 왼쪽 칸에 둔다. 가안대로 화면 오른쪽 끝에 붙도록
 * 남는 틈만큼 오른쪽으로 민다(탭 줄 아래 빈 자리로 들어간다).
 */
let edgeTimer = null;
export function fitEdge() {
  const root = document.documentElement;
  const host = panel?.parentElement;
  if (!host || host.id !== "chat-notifications" || !panel.offsetParent) { root.style.removeProperty("--cc-edge-shift"); return; }
  const cur = parseFloat(root.style.getPropertyValue("--cc-edge-shift")) || 0;
  const right = panel.getBoundingClientRect().right - cur;
  let shift = Math.max(0, Math.round(root.clientWidth - right));
  // 화면이 낮아 탭 줄과 겹치면 밀지 않는다
  const rail = document.querySelector("#sidebar-tabs, #sidebar > nav.tabs");
  const railBox = rail?.getBoundingClientRect();
  if (railBox && railBox.height && railBox.bottom + 8 > panel.getBoundingClientRect().top) shift = 0;
  if (shift !== cur) root.style.setProperty("--cc-edge-shift", `${shift}px`);
  clearTimeout(edgeTimer);
  // 사이드바 접기 움직임이 끝난 뒤 한 번 더 잰다
  if (!fitEdge._again) edgeTimer = setTimeout(() => { fitEdge._again = true; fitEdge(); fitEdge._again = false; }, 400);
}

export function removeComposers() {
  if (!panel) return;
  const cm = panel.querySelector("#chat-message");
  if (cm && panel.isConnected) panel.replaceWith(cm);
  else panel.remove();
  panel = null;
  document.querySelectorAll(".cc-composer-host").forEach(n => n.classList.remove("cc-composer-host"));
  document.documentElement.style.removeProperty("--cc-edge-shift");
  refreshChatBar();
}

/** 공개 범위 고르기를 없앴으니 기본값은 항상 공개 */
async function forcePublic() {
  try {
    // 설정 목록(Map)이 없는 환경(테스트 목업 등)에서도 경고 없이 넘어간다
    const s = { has: k => !!game.settings?.settings?.has?.(k) };
    if (s.has("core.messageMode") && game.settings.get("core", "messageMode") !== "public") await game.settings.set("core", "messageMode", "public");
    else if (s.has("core.rollMode") && game.settings.get("core", "rollMode") !== "publicroll") await game.settings.set("core", "rollMode", "publicroll");
  } catch (err) { console.warn("crafter-core | 공개 범위 기본값", err); }
}

export function setupComposer() {
  Hooks.on("chatMessage", onChatMessage);
  document.addEventListener("keydown", onInputKey, true);
  Hooks.on(USER_DATA_CHANGED, () => { if (on()) renderColors(); });
  window.addEventListener("resize", () => { if (on()) fitEdge(); });
  Hooks.on("preCreateChatMessage", onPreCreate);
  Hooks.on("controlToken", () => { if (on() && !loadLocal("chatWho", null)) renderWho(); });
  Hooks.on("updateActor", actor => { if (on() && actor.id === who?.actorId) { who.name = actor.name; renderWho(); } });
}

export function enableComposer() {
  if (loadLocal("chatFormat", false)) document.documentElement.classList.add("cc-show-format");
  forcePublic();
  decorateComposers();
}
