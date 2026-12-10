import { addDismiss } from "../ui/dismiss.mjs";
import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket, gmIds } from "../net/socket.mjs";
import { esc, toast, formModal, confirmBox, playSound, serverNow, whenReady, dockSlot, cleanupDock } from "../ui/overlay.mjs";
import { registerCard, refreshCardsButton } from "./safety-cards.mjs";
import { getRuleProfile, PROFILE_CHANGED } from "../api/rule-profiles.mjs";

/**
 * 지난 이야기: 입력한 줄거리를 영화 크레딧처럼 문단 단위로 띄워 모두에게 보여 준다.
 * GM이 BGM과 '어드밴티지' 보상을 정해 두면, 재생한 플레이어가 보상을 받는다.
 */
const FEATURE = "recap";
const ADV = "advantages";
const DRAFT = "recapDraft";
const opts = () => getFeatureState(FEATURE).options;
/** 보상 내용은 룰 프로필에서 (룰마다 다르므로) */
const reward = () => getRuleProfile().reward;
export const ADVANTAGE_HOOK = "crafterCore.advantageChanged";

// 0.9.8: 전체 흐름을 3배 빠르게 (사용자 요청)
const SPEED = { slow: 1.4 / 3, normal: 1 / 3, fast: 0.7 / 3 };
const leaderId = () => (game.users.activeGM ?? game.users.find(u => u.isGM && u.active))?.id;
const isLeader = () => leaderId() === game.user.id;

let sound = null;
let pendingReward = null;
let playing = null;

export const recapFeature = {
  setup() {
    game.settings.register(MODULE_ID, ADV, {
      scope: "world", config: false, type: Object, default: { holdings: {}, lastRewardAt: 0 },
      onChange: () => renderChip()
    });
    Hooks.on(PROFILE_CHANGED, () => renderChip());
    game.settings.register(MODULE_ID, DRAFT, { scope: "client", config: false, type: Object, default: {} });

    registerCard({ id: "recap", feature: FEATURE, icon: "fa-solid fa-film", title: "지난 이야기", sub: "줄거리를 영화 크레딧처럼", tone: "recap", open: openRecap });
    registerCard({ id: "adv", feature: FEATURE, icon: "fa-solid fa-gift", title: "어드밴티지", sub: "보유 현황 보기·조정", tone: "info",
      visible: () => game.user.isGM, open: openAdvantageManager });

    onSocket("recap", (p, { senderId }) => {
      if (!isEnabled(FEATURE)) return;
      playRecap(p);
      if (isLeader()) grantRecapReward(senderId, p);
    });
    onSocket("recapStop", () => stopRecap(true));
    onSocket("advReward", p => { if (isEnabled(FEATURE)) queueReward(p); });
    onSocket("advOp", async (p, { senderId }) => {
      if (!isLeader()) return;
      const sender = game.users.get(senderId);
      // 플레이어는 자기 것을 '사용'만, GM은 누구든 조정 가능
      if (!sender?.isGM && !(p.op === "use" && p.userId === senderId)) return;
      await changeAdvantage(p.userId, p.op === "use" ? -1 : p.delta, p.op === "use" ? "use" : "gm");
    });
  },
  enable() { whenReady(() => { refreshCardsButton(); renderChip(); }); },
  update() { renderChip(); },
  disable() {
    stopRecap(true);
    document.getElementById("crafter-adv-chip")?.closest(".crafter-dock__item")?.remove();
    refreshCardsButton();
    cleanupDock();
  }
};

/* ═══════════════ 재생 ═══════════════ */

async function openRecap() {
  const draft = game.settings.get(MODULE_ID, DRAFT) ?? {};
  const o = opts();
  const rw = reward();
  const rewardText = o.rewardEnabled ? `재생하면 ${rw.icon} ${rw.label} +${rw.amount}을(를) 받아요${o.rewardCooldown > 0 ? ` (${o.rewardCooldown}시간에 한 번)` : ""}.` : "";
  const res = await formModal({
    title: "지난 이야기", icon: "fa-solid fa-film", tone: "recap", submitLabel: "모두에게 재생",
    intro: `빈 줄로 문단을 나눠요. 문단마다 차례로 떠올랐다 사라져요. ${o.bgm ? "설정된 BGM이 함께 나와요. " : ""}${rewardText}`,
    fields: [
      { name: "title", type: "text", label: "제목", value: draft.title ?? "지난 이야기" },
      { name: "text", type: "textarea", label: "줄거리", rows: 10, maxlength: 6000, value: draft.text ?? "",
        placeholder: "예: 1925년 겨울, 아컴의 한 저택에서…\n\n일행은 지하실에서 낡은 일기장을 발견했다." },
      { name: "speed", type: "radio", label: "속도", choices: [
        { value: o.speed ?? "normal", label: { slow: "느리게", normal: "보통", fast: "빠르게" }[o.speed ?? "normal"], hint: "기본" },
        ...["slow", "normal", "fast"].filter(v => v !== (o.speed ?? "normal")).map(v => ({ value: v, label: { slow: "느리게", normal: "보통", fast: "빠르게" }[v] }))
      ] }
    ]
  });
  if (!res) return;
  await game.settings.set(MODULE_ID, DRAFT, { title: res.title, text: res.text });
  const paragraphs = res.text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  if (!paragraphs.length) return ui.notifications.warn("줄거리를 입력해 주세요.");
  const p = { title: res.title || "지난 이야기", paragraphs, speed: res.speed, name: game.user.name, start: serverNow() + 600 };
  p.duration = totalDuration(p);
  emitSocket("recap", p);
}

const paraSec = (text, mult) => Math.min(16, 3.2 + text.length * 0.055) * mult;
const TITLE_SEC = 4;
function totalDuration(p) {
  const m = SPEED[p.speed] ?? 1;
  return (TITLE_SEC * m + p.paragraphs.reduce((a, t) => a + paraSec(t, m), 0) + 2) * 1000;
}

function playRecap(p) {
  stopRecap(false);
  const m = SPEED[p.speed] ?? 1;
  const el = document.createElement("div");
  el.id = "crafter-recap";
  el.innerHTML = `<div class="crafter-recap__stage"></div>
    <div class="crafter-recap__by">${esc(p.name)}님이 재생</div>
    <div class="crafter-recap__controls">
      <button type="button" data-skip><i class="fa-solid fa-forward"></i> 나만 건너뛰기</button>
      ${game.user.isGM || p.name === game.user.name ? `<button type="button" data-stop><i class="fa-solid fa-stop"></i> 모두 종료</button>` : ""}
    </div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("is-in"));
  const stage = el.querySelector(".crafter-recap__stage");
  el.querySelector("[data-skip]").addEventListener("click", () => stopRecap(true));
  addDismiss({ el, close: () => stopRecap(true) });
  el.querySelector("[data-stop]")?.addEventListener("click", () => emitSocket("recapStop", {}));

  // 장면 목록: 제목 → 문단들. 서버 시각 기준이라 늦게 받은 사람도 같은 곳을 본다.
  const scenes = [{ html: `<h1>${esc(p.title)}</h1>`, sec: TITLE_SEC * m, cls: "is-title" },
    ...p.paragraphs.map(t => ({ html: `<p>${esc(t).replace(/\n/g, "<br>")}</p>`, sec: paraSec(t, m) }))];
  const timers = [];
  let at = p.start - serverNow();
  for (const s of scenes) {
    const startIn = at, ms = s.sec * 1000;
    at += ms;
    if (startIn + ms < 0) continue;
    timers.push(setTimeout(() => {
      const node = document.createElement("div");
      node.className = `crafter-recap__para ${s.cls ?? ""}`;
      node.style.setProperty("--d", `${ms}ms`);
      node.innerHTML = s.html;
      stage.append(node);
      setTimeout(() => node.remove(), ms + 50);
    }, Math.max(0, startIn)));
  }
  timers.push(setTimeout(() => stopRecap(true), Math.max(0, at + 1500)));
  playing = { el, timers };
  startBgm();
}

async function startBgm() {
  const o = opts();
  if (!o.bgm) return;
  try {
    const AH = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
    sound = await AH.play({ src: o.bgm, volume: (o.bgmVolume ?? 60) / 100, loop: true, channel: "music" }, false);
    if (!playing) stopBgm();
  } catch (err) { console.warn("crafter-core | 지난 이야기 BGM 재생 실패", err); }
}

function stopBgm() {
  const s = sound;
  sound = null;
  if (!s) return;
  try {
    if (typeof s.fade === "function") { s.fade(0, { duration: 1800 }); setTimeout(() => s.stop?.(), 1900); }
    else s.stop?.();
  } catch { s.stop?.(); }
}

function stopRecap(showReward) {
  if (playing) {
    playing.timers.forEach(clearTimeout);
    const el = playing.el;
    el.classList.remove("is-in");
    setTimeout(() => el.remove(), 600);
    playing = null;
  }
  stopBgm();
  if (showReward && pendingReward) { const r = pendingReward; pendingReward = null; showReward_(r); }
}

/* ═══════════════ 어드밴티지 ═══════════════ */

export function getAdvantages() {
  return foundry.utils.deepClone(game.settings.get(MODULE_ID, ADV)?.holdings ?? {});
}

async function grantRecapReward(userId, p) {
  const o = opts();
  const user = game.users.get(userId);
  const rw = reward();
  if (!o.rewardEnabled || !rw.label || !user || user.isGM) return;
  const state = game.settings.get(MODULE_ID, ADV) ?? {};
  const cooldown = (o.rewardCooldown ?? 0) * 3600_000;
  if (cooldown && Date.now() - (state.lastRewardAt ?? 0) < cooldown) {
    emitSocket("advReward", { userId, denied: true, name: user.name }, { recipients: [userId], local: userId === game.user.id });
    return;
  }
  const amount = Math.max(1, Number(rw.amount) || 1);
  await changeAdvantage(userId, amount, "recap", { lastRewardAt: Date.now() });
  emitSocket("advReward", { userId, name: user.name, amount, icon: rw.icon || "🎲", label: rw.label, note: rw.note, at: p.start + p.duration });
}

async function changeAdvantage(userId, delta, reason, extra = {}) {
  const state = foundry.utils.deepClone(game.settings.get(MODULE_ID, ADV) ?? {});
  state.holdings ??= {};
  const before = state.holdings[userId] ?? 0;
  const after = Math.max(0, before + delta);
  if (after === before && !Object.keys(extra).length) return;
  state.holdings[userId] = after;
  Object.assign(state, extra);
  await game.settings.set(MODULE_ID, ADV, state);
  const o = { rewardIcon: reward().icon, rewardLabel: reward().label };
  if (reason === "use" && after < before) {
    const user = game.users.get(userId);
    ChatMessage.create({
      content: `<div class="crafter-adv-msg"><span class="crafter-adv-msg__icon">${esc(o.rewardIcon || "🎲")}</span> <strong>${esc(user?.name)}</strong>님이 <strong>${esc(o.rewardLabel || "어드밴티지")}</strong>를 사용했어요 <small>(남은 ${after})</small></div>`,
      speaker: { alias: "어드밴티지" }
    });
  }
  // 룰 모듈이 실제 보너스(예: 보너스 주사위)를 붙일 수 있게 알린다.
  Hooks.callAll(ADVANTAGE_HOOK, { userId, delta: after - before, total: after, reason, label: o.rewardLabel, icon: o.rewardIcon });
}

/** 다른 모듈/매크로에서: 어드밴티지 지급·차감 (GM만) */
export async function addAdvantage(userId, delta = 1) {
  if (!game.user.isGM) return ui.notifications.warn("GM만 조정할 수 있어요.");
  if (isLeader()) return changeAdvantage(userId, delta, "gm");
  emitSocket("advOp", { op: "add", userId, delta }, { recipients: [leaderId()], local: false });
}

function useAdvantage() {
  if (!leaderId()) return ui.notifications.warn("GM이 접속해 있을 때 사용할 수 있어요.");
  if (isLeader()) return changeAdvantage(game.user.id, -1, "use");
  emitSocket("advOp", { op: "use", userId: game.user.id }, { recipients: [leaderId()], local: false });
}

function queueReward(p) {
  if (playing && (p.at ?? 0) > serverNow()) pendingReward = p;
  else showReward_(p);
}

function showReward_(p) {
  if (p.denied) {
    if (p.userId === game.user.id) toast({ icon: "fa-solid fa-hourglass-half", tone: "info", title: "이번 세션 보상은 이미 받았어요", duration: 4000 });
    return;
  }
  if (p.userId !== game.user.id) {
    toast({ icon: "fa-solid fa-gift", tone: "recap", title: `${p.name}  +${p.amount} ${p.icon}`, body: p.label, duration: 3500 });
    return;
  }
  document.getElementById("crafter-reward")?.remove();
  const el = document.createElement("div");
  el.id = "crafter-reward";
  el.innerHTML = `<div class="crafter-reward__burst"></div>
    <div class="crafter-reward__main"><span class="crafter-reward__plus">+${p.amount}</span><span class="crafter-reward__icon">${esc(p.icon)}</span></div>
    <div class="crafter-reward__label">${esc(p.label)} 획득!</div>${p.note ? `<div class="crafter-reward__note">${esc(p.note)}</div>` : ""}`;
  document.body.append(el);
  playSound("sounds/notify.wav", 0.5);
  setTimeout(() => el.classList.add("is-out"), 2600);
  setTimeout(() => el.remove(), 3200);
}

/* 보유 칩: 내가 가진 어드밴티지를 도크에 작게 보여 주고, 누르면 사용 */
function renderChip() {
  if (!game.ready) return;
  const o = { rewardIcon: reward().icon, rewardLabel: reward().label, note: reward().note };
  const n = getAdvantages()[game.user.id] ?? 0;
  const existing = document.getElementById("crafter-adv-chip");
  if (!isEnabled(FEATURE) || game.user.isGM || n <= 0) {
    if (existing) { existing.closest(".crafter-dock__item").remove(); cleanupDock(); }
    return;
  }
  let btn = existing;
  if (!btn) {
    const item = document.createElement("div");
    item.className = "crafter-dock__item";
    item.innerHTML = `<button type="button" id="crafter-adv-chip" class="crafter-dock-btn crafter-adv-chip"></button>`;
    dockSlot("row").append(item);
    btn = item.querySelector("button");
    btn.addEventListener("click", async () => {
      const ok = await confirmBox({ title: "어드밴티지 사용", icon: "fa-solid fa-dice",
        text: `${reward().icon || "🎲"} ${reward().label || "어드밴티지"} 1개를 사용할까요?`, hint: "채팅에 사용 기록이 남아요.", confirmLabel: "사용하기" });
      if (ok) useAdvantage();
    });
  }
  btn.innerHTML = `<span class="crafter-adv-chip__icon">${esc(o.rewardIcon || "🎲")}</span><span>×${n}</span>`;
  btn.dataset.tooltip = `${o.rewardLabel || "어드밴티지"} ${n}개 보유${o.note ? ` · ${o.note}` : ""} · 눌러서 사용`;
}

/* GM: 보유 현황 보고 +/- */
function openAdvantageManager() {
  const o = { ...opts(), rewardIcon: reward().icon, rewardLabel: reward().label, rewardAmount: reward().amount };
  const id = "crafter-adv-manager";
  document.getElementById(id)?.remove();
  const wrap = document.createElement("div");
  wrap.id = id;
  wrap.className = "crafter-center is-dim is-modal";
  const rows = () => game.users.filter(u => !u.isGM).map(u => `<li><span class="crafter-adv-name" style="--user-color:${u.color?.css ?? u.color}">${esc(u.name)}</span>
      <button type="button" data-d="-1" data-u="${u.id}" aria-label="빼기">−</button><strong>${getAdvantages()[u.id] ?? 0}</strong>
      <button type="button" data-d="1" data-u="${u.id}" aria-label="더하기">+</button></li>`).join("");
  wrap.innerHTML = `<div class="crafter-center__panel crafter-form tone-recap" role="dialog">
    <header><i class="fa-solid fa-gift"></i><h2>${esc(o.rewardIcon || "🎲")} ${esc(o.rewardLabel || "어드밴티지")} 현황</h2></header>
    <p class="crafter-form__intro">${o.rewardEnabled ? `지난 이야기를 재생한 플레이어가 +${o.rewardAmount} 받아요.` : "보상이 꺼져 있어요. 기능 관리 > 지난 이야기 옵션에서 켤 수 있어요."} 여기서 직접 더하거나 뺄 수도 있어요. 보상 이름은 도구 탭 > 룰 프로필에서 바꿔요.</p>
    <ul class="crafter-adv-list">${rows()}</ul>
    <footer><button type="button" data-reset>쿨타임 초기화</button><button type="button" class="is-primary" data-close>닫기</button></footer></div>`;
  document.body.append(wrap);
  const refresh = () => { const ul = wrap.querySelector(".crafter-adv-list"); if (ul) ul.innerHTML = rows(); };
  const hook = Hooks.on(ADVANTAGE_HOOK, refresh);
  const close = () => { wrap.remove(); Hooks.off(ADVANTAGE_HOOK, hook); };
  wrap.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) { if (ev.target === wrap) close(); return; }
    if (b.dataset.close != null) return close();
    if (b.dataset.reset != null) {
      const s = foundry.utils.deepClone(game.settings.get(MODULE_ID, ADV) ?? {});
      s.lastRewardAt = 0;
      await game.settings.set(MODULE_ID, ADV, s);
      return ui.notifications.info("다음 지난 이야기 재생 때 다시 보상을 받을 수 있어요.");
    }
    if (b.dataset.u) { await addAdvantage(b.dataset.u, Number(b.dataset.d)); setTimeout(refresh, 300); }
  });
}

export { openRecap, playRecap };
