import { addDismiss } from "../ui/dismiss.mjs";
import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket, gmIds } from "../net/socket.mjs";
import {
  esc, dockSlot, cleanupDock, toast, centerPanel, formModal, playSound, serverNow, formatClock, whenReady, bindMenuKeys } from "../ui/overlay.mjs";

const FEATURE = "safety-cards";
const BREAK_SETTING = "breakState";
const opts = () => getFeatureState(FEATURE).options;

/* ═══════════════ 기능 진입점 ═══════════════ */

export const safetyCardsFeature = {
  setup() {
    game.settings.register(MODULE_ID, BREAK_SETTING, {
      scope: "world", config: false, type: Object, default: { active: false },
      onChange: () => renderBreak()
    });

    onSocket("xcard", payload => { if (isEnabled(FEATURE)) showXCard(payload); });
    onSocket("away", () => renderAway());
    onSocket("returned", p => {
      if (!isEnabled(FEATURE)) return;
      toast({ icon: "fa-solid fa-person-walking-arrow-loop-left", tone: "away", title: `${p.name}님이 복귀했어요`, duration: 5000 });
    });
    onSocket("breakRequest", p => { if (isEnabled(FEATURE)) showBreakRequest(p); });
    onSocket("resumed", () => {
      if (!isEnabled(FEATURE)) return;
      toast({ icon: "fa-solid fa-play", tone: "break", title: "게임을 다시 시작합니다", duration: 4000 });
    });

    Hooks.on("updateUser", (user, changes) => {
      if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) || "active" in changes) renderAway();
    });
    Hooks.on("userConnected", () => renderAway());
  },
  enable() {
    whenReady(() => {
      if (!isEnabled(FEATURE)) return;
      refreshCardsButton();
      renderAway();
      renderBreak();
    });
  },
  update() { renderAway(); },
  disable() {
    closeMenu();
    refreshCardsButton();
    dockSlot("stack").querySelectorAll(".crafter-away").forEach(n => n.remove());
    document.getElementById("crafter-away-return")?.remove();
    stopBreakUI();
    cleanupDock();
  }
};

/* ═══════════════ 도크 버튼과 카드 메뉴 ═══════════════ */

/** 카드 메뉴 항목. 다른 기능(지난 이야기 등)도 registerCard로 끼워 넣는다. */
const CARDS = [
  { id: "x", feature: FEATURE, icon: "fa-solid fa-xmark", title: "X카드", sub: "이 장면을 넘어가 주세요", tone: "x", open: () => openXCard() },
  { id: "away", feature: FEATURE, icon: "fa-solid fa-moon", title: "자리비움", sub: "잠시 자리를 비워요", tone: "away", open: () => openAway() },
  { id: "break", feature: FEATURE, icon: "fa-solid fa-mug-hot", title: "쉬는시간", sub: "휴식을 요청하거나 공지해요", tone: "break", open: () => openBreak() }
];
export function registerCard(card) { CARDS.push(card); }
const visibleCards = () => CARDS.filter(c => isEnabled(c.feature) && (c.visible?.() ?? true));

/** 보여 줄 카드가 하나라도 있으면 '카드' 버튼을 달고, 없으면 뗀다. */
export function refreshCardsButton() {
  if (!game.ready) return;
  const existing = document.getElementById("crafter-cards-btn");
  if (!visibleCards().length) {
    existing?.closest(".crafter-dock__item")?.remove();
    closeMenu();
    cleanupDock();
    return;
  }
  if (existing) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-cards-btn" class="crafter-dock-btn" aria-haspopup="true" aria-expanded="false"
      data-tooltip="안전·진행 카드">
      <i class="fa-solid fa-layer-group"></i><span>진행</span></button>`;
  dockSlot("row").prepend(item);
  item.querySelector("button").addEventListener("click", toggleMenu);
}

function toggleMenu() {
  if (document.getElementById("crafter-cards-menu")) return closeMenu();
  const btn = document.getElementById("crafter-cards-btn");
  const menu = document.createElement("div");
  menu.id = "crafter-cards-menu";
  menu.setAttribute("role", "menu");
  const list = visibleCards();
  menu.innerHTML = list.map(c => `
    <button type="button" role="menuitem" class="crafter-card-tile tone-${c.tone}" data-card="${c.id}">
      <i class="${c.icon}"></i><strong>${c.title}</strong><small>${c.sub}</small>
    </button>`).join("");
  btn.closest(".crafter-dock__item").append(menu);
  btn.setAttribute("aria-expanded", "true");
  menu.addEventListener("click", ev => {
    const id = ev.target.closest("[data-card]")?.dataset.card;
    if (!id) return;
    closeMenu();
    list.find(c => c.id === id)?.open();
  });
  setTimeout(() => document.addEventListener("mousedown", outsideClose), 0);
  bindMenuKeys(menu, btn, closeMenu);
}

function outsideClose(ev) {
  if (!ev.target.closest("#crafter-cards-menu, #crafter-cards-btn")) closeMenu();
}

function closeMenu() {
  document.getElementById("crafter-cards-menu")?.remove();
  document.getElementById("crafter-cards-btn")?.setAttribute("aria-expanded", "false");
  document.removeEventListener("mousedown", outsideClose);
}

/* ═══════════════ X카드 ═══════════════ */

async function openXCard() {
  const res = await formModal({
    title: "X카드", icon: "fa-solid fa-xmark", tone: "x", submitLabel: "X카드 내기",
    intro: "누가 냈는지는 표시되지 않아요. 이유를 설명할 필요도 없어요.",
    fields: [
      { name: "text", type: "textarea", label: "함께 보낼 말 (선택)", placeholder: "예: 이 묘사는 건너뛰어 주세요" },
      { name: "gmOnly", type: "checkbox", label: "GM에게만 보내기" }
    ]
  });
  if (!res) return;
  const payload = { text: res.text, gmOnly: res.gmOnly };
  if (res.gmOnly) {
    emitSocket("xcard", payload, { recipients: gmIds(), local: game.user.isGM });
    if (!game.user.isGM) toast({ icon: "fa-solid fa-xmark", tone: "x", title: "GM에게 X카드를 전달했어요", body: "익명으로 전달됐어요.", duration: 4000 });
  } else {
    emitSocket("xcard", payload);
  }
}

function showXCard({ text, gmOnly }) {
  document.getElementById("crafter-xcard")?.remove();
  const o = opts();
  const el = document.createElement("div");
  el.id = "crafter-xcard";
  el.innerHTML = `<div class="crafter-xcard__card" role="alertdialog" aria-label="X카드">
      <div class="crafter-xcard__mark"><i class="fa-solid fa-xmark"></i></div>
      <h2>X카드</h2>
      <p class="crafter-xcard__lead">${gmOnly ? "GM에게만 전달된 X카드예요." : "누군가 X카드를 냈어요. 이 장면은 넘어갈게요."}</p>
      ${text ? `<blockquote>${esc(text)}</blockquote>` : ""}
      <button type="button">확인</button>
    </div>`;
  document.body.append(el);
  const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 250); };
  el.querySelector("button").addEventListener("click", close);
  el.querySelector("button").focus();
  addDismiss({ el, close });
  if (o.sound) playSound("sounds/notify.wav", 0.7);
  if (o.xAutoClose > 0) setTimeout(close, o.xAutoClose * 1000);
}

/* ═══════════════ 자리비움 ═══════════════ */

const socketAway = new Map();   // userId → 상태 (플래그 저장이 막혔을 때 대비)

async function openAway() {
  const res = await formModal({
    title: "자리비움", icon: "fa-solid fa-moon", tone: "away", submitLabel: "자리 비우기",
    fields: [
      { name: "reason", type: "text", label: "사유 (선택)", placeholder: "예: 택배 받으러" },
      { name: "minutes", type: "number", label: "예상 시간 (선택)", suffix: "분", min: 0, max: 600 }
    ]
  });
  if (!res) return;
  await setAway({ reason: res.reason, minutes: res.minutes, since: serverNow() });
}

async function setAway(state) {
  socketAway.set(game.user.id, state);
  try {
    if (state) await game.user.setFlag(MODULE_ID, "away", state);
    else await game.user.unsetFlag(MODULE_ID, "away");
  } catch (err) {
    console.warn("crafter-core | 사용자 플래그 저장 실패, 소켓으로만 알립니다.", err);
  }
  emitSocket("away", { userId: game.user.id, state }, { local: false });
  renderAway();
}

onSocket("away", ({ userId, state }) => {
  if (state) socketAway.set(userId, state); else socketAway.delete(userId);
});

function awayState(user) {
  return user.getFlag(MODULE_ID, "away") ?? socketAway.get(user.id) ?? null;
}

let awayTimer = null;

function renderAway() {
  if (!isEnabled(FEATURE) || !game.ready) return;
  const stack = dockSlot("stack");
  const away = game.users.filter(u => u.active && awayState(u));
  stack.replaceChildren(...away.map(u => {
    const st = awayState(u);
    const el = document.createElement("div");
    el.className = "crafter-away";
    el.style.setProperty("--user-color", u.color?.css ?? u.color ?? "#888");
    el.innerHTML = `<i class="fa-solid fa-moon"></i>
      <div><strong>${esc(u.name)}</strong> 자리 비움
        ${st.reason ? `<span class="crafter-away__reason">${esc(st.reason)}</span>` : ""}
        <span class="crafter-away__time" data-since="${st.since}" data-minutes="${st.minutes || 0}"></span></div>`;
    return el;
  }));
  updateAwayTimes();
  clearInterval(awayTimer);
  awayTimer = away.length ? setInterval(updateAwayTimes, 15000) : null;

  // 내가 자리 비움이면 가운데 복귀 버튼
  const mine = awayState(game.user);
  if (mine) showReturnPanel(mine);
  else document.getElementById("crafter-away-return")?.remove();
  cleanupDock();
}

function elapsedText(since, minutes) {
  const passed = Math.max(0, Math.floor((serverNow() - since) / 60000));
  const plan = minutes ? `약 ${minutes}분 예정 · ` : "";
  return `${plan}${passed}분 지남`;
}

function updateAwayTimes() {
  document.querySelectorAll(".crafter-away__time, .crafter-return__time").forEach(el => {
    el.textContent = elapsedText(Number(el.dataset.since), Number(el.dataset.minutes));
  });
}

function showReturnPanel(st) {
  if (document.getElementById("crafter-away-return")) return updateAwayTimes();
  const panel = centerPanel({
    id: "crafter-away-return", className: "tone-away",
    html: `<i class="fa-solid fa-moon crafter-center__icon"></i>
      <h2>자리 비움 중</h2>
      ${st.reason ? `<p>${esc(st.reason)}</p>` : ""}
      <p class="crafter-return__time" data-since="${st.since}" data-minutes="${st.minutes || 0}"></p>
      <button type="button" class="is-primary"><i class="fa-solid fa-person-walking-arrow-loop-left"></i> 복귀하기</button>`
  });
  updateAwayTimes();
  panel.querySelector("button").addEventListener("click", async () => {
    panel.remove();
    await setAway(null);
    emitSocket("returned", { name: game.user.name });
  });
}

/* ═══════════════ 쉬는시간 ═══════════════ */

async function openBreak() {
  const fields = [
    { name: "reason", type: "text", label: "사유 (선택)", placeholder: "예: 화장실, 간식" },
    { name: "minutes", type: "number", label: "휴식 시간", value: 10, suffix: "분", min: 1, max: 120 }
  ];
  if (game.user.isGM) fields.unshift({
    name: "mode", type: "radio", label: "방식", choices: [
      { value: "announce", label: "쉬는시간 공지", hint: "게임을 일시정지하고 모두에게 타이머를 띄워요" },
      { value: "request", label: "쉬는시간 요청", hint: "다른 참가자에게 휴식 요청 알림만 보내요" }
    ]
  });
  const res = await formModal({ title: "쉬는시간", icon: "fa-solid fa-mug-hot", tone: "break", submitLabel: "보내기", fields });
  if (!res) return;
  const minutes = Math.max(1, res.minutes || 10);
  if (game.user.isGM && res.mode === "announce") return announceBreak(res.reason, minutes);
  emitSocket("breakRequest", { name: game.user.name, reason: res.reason, minutes });
}

function showBreakRequest({ name, reason, minutes }) {
  const actions = game.user.isGM ? [{ label: "공지로 시작", onClick: () => announceBreak(reason, minutes) }] : [];
  toast({
    icon: "fa-solid fa-mug-hot", tone: "break", duration: 15000, actions,
    title: `${name}님이 쉬는시간을 요청했어요`,
    body: [reason, `${minutes}분`].filter(Boolean).join(" · ")
  });
  if (opts().sound) playSound("sounds/notify.wav", 0.4);
}

async function announceBreak(reason, minutes) {
  if (!game.user.isGM) return;
  await game.settings.set(MODULE_ID, BREAK_SETTING, {
    active: true, reason: reason ?? "", seconds: minutes * 60, start: serverNow(), by: game.user.name
  });
  game.togglePause(true, { broadcast: true });
}

async function resumeGame() {
  if (!game.user.isGM) return;
  await game.settings.set(MODULE_ID, BREAK_SETTING, { active: false });
  game.togglePause(false, { broadcast: true });
  emitSocket("resumed", {});
}

let breakTimer = null;
let breakEndedPlayed = false;

function stopBreakUI() {
  clearInterval(breakTimer);
  breakTimer = null;
  document.getElementById("crafter-break")?.remove();
}

function renderBreak() {
  if (!game.ready) return;
  const st = game.settings.get(MODULE_ID, BREAK_SETTING);
  if (!isEnabled(FEATURE) || !st?.active) {
    stopBreakUI();
    breakEndedPlayed = false;
    return;
  }
  const isGM = game.user.isGM;
  const panel = centerPanel({
    id: "crafter-break", className: "tone-break",
    html: `<i class="fa-solid fa-mug-hot crafter-center__icon"></i>
      <h2 data-title>쉬는 시간</h2>
      ${st.reason ? `<p>${esc(st.reason)}</p>` : ""}
      <div class="crafter-break__clock" data-clock>--:--</div>
      <p class="crafter-break__note" data-note>게임이 일시정지됐어요. 끝나면 알려 드릴게요.</p>
      ${isGM ? `<button type="button" class="is-primary" data-resume><i class="fa-solid fa-play"></i> 지금 재개</button>` : ""}`
  });
  panel.querySelector("[data-resume]")?.addEventListener("click", resumeGame);

  const end = st.start + st.seconds * 1000;
  const tick = () => {
    const left = end - serverNow();
    panel.querySelector("[data-clock]").textContent = formatClock(left);
    if (left <= 0) {
      clearInterval(breakTimer);
      panel.classList.add("is-ended");
      panel.querySelector("[data-title]").textContent = "쉬는 시간이 끝났어요";
      panel.querySelector("[data-note]").textContent = isGM ? "준비되면 재개를 눌러 주세요." : "GM이 곧 게임을 다시 시작해요.";
      const btn = panel.querySelector("[data-resume]");
      if (btn) btn.innerHTML = `<i class="fa-solid fa-play"></i> 재개하기`;
      if (!breakEndedPlayed) { breakEndedPlayed = true; playSound("sounds/notify.wav", 0.6); }
    }
  };
  clearInterval(breakTimer);
  tick();
  if (end - serverNow() > 0) breakTimer = setInterval(tick, 500);
}
