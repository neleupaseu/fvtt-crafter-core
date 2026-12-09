import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { esc, dockSlot, cleanupDock, formModal, toast, playSound, serverNow, formatClock, whenReady } from "../ui/overlay.mjs";
import { newId } from "../net/world-store.mjs";
import { registerToolEntry, refreshToolsButton } from "./tools-menu.mjs";

/**
 * 타이머: 도크 '도구' 메뉴에서 시작한다. 모두에게 보이는 타이머와 나만 보는 타이머가 있다.
 * 남은 시간은 서버 시각 기준이라 모두 같은 숫자를 본다. 진행 중인 타이머는 도크 위에 작은 알약으로 뜬다.
 */
const FEATURE = "timer";
const timers = new Map();   // id → { id, label, end, total, by, shared }
let tick = null;

const opts = () => getFeatureState(FEATURE).options ?? {};
const canStartShared = () => game.user.isGM || opts().playersShared !== false;
const canStop = t => !t.shared || game.user.isGM || t.by === game.user.id;

/* ───────── 시작 ───────── */

export async function startTimerDialog() {
  const scopes = canStartShared()
    ? [{ value: "all", label: "모두에게 보이기" }, { value: "me", label: "나만 보기" }]
    : [{ value: "me", label: "나만 보기", hint: "GM이 모두에게 보이는 타이머를 막아 두었어요" }];
  const res = await formModal({
    title: "타이머", icon: "fa-solid fa-stopwatch", tone: "info", submitLabel: "시작",
    fields: [
      { name: "label", type: "text", label: "이름", value: "타이머", placeholder: "예: 탐색 제한 시간" },
      { name: "min", type: "number", label: "분", value: 3, min: 0, max: 180 },
      { name: "sec", type: "number", label: "초", value: 0, min: 0, max: 59 },
      { name: "scope", type: "radio", label: "보이는 사람", choices: scopes }
    ]
  });
  if (!res) return;
  const ms = (Math.min(180, res.min) * 60 + Math.min(59, res.sec)) * 1000;
  if (ms < 1000) return ui.notifications.warn("1초 이상으로 정해 주세요.");
  startTimer({ label: res.label || "타이머", ms, shared: res.scope === "all" });
}

/** 타이머 시작 (API로도 쓴다) */
export function startTimer({ label = "타이머", ms, shared = true }) {
  const t = { id: newId(), label: String(label).slice(0, 40), end: serverNow() + ms, total: ms, by: game.user.id, shared: !!shared };
  if (t.shared) emitSocket("timer", { op: "start", timer: t });
  else addTimer(t);
  return t.id;
}

export function stopTimer(id) {
  const t = timers.get(id);
  if (!t) return;
  if (t.shared) emitSocket("timer", { op: "stop", id });
  else removeTimer(id);
}

/* ───────── 표시 ───────── */

function addTimer(t) {
  timers.set(t.id, { ...t, done: false });
  render();
  if (!tick) tick = setInterval(update, 250);
}

function removeTimer(id) {
  timers.delete(id);
  document.querySelector(`.crafter-timer[data-id="${id}"]`)?.remove();
  if (!timers.size) { clearInterval(tick); tick = null; }
  cleanupDock();
}

function render() {
  if (!game.ready || !isEnabled(FEATURE)) return;
  const slot = dockSlot("timers");
  for (const t of timers.values()) {
    if (slot.querySelector(`.crafter-timer[data-id="${t.id}"]`)) continue;
    const el = document.createElement("div");
    el.className = `crafter-timer${t.shared ? "" : " is-private"}`;
    el.dataset.id = t.id;
    const who = game.users.get(t.by)?.name ?? "";
    el.innerHTML = `<i class="fa-solid fa-stopwatch"></i>
      <span class="crafter-timer__label" title="${t.shared ? `${esc(who)}님이 시작 · 모두에게 보임` : "나만 보임"}">${esc(t.label)}</span>
      <span class="crafter-timer__clock">--:--</span>
      ${canStop(t) ? `<button type="button" class="crafter-timer__stop" aria-label="멈추기" title="멈추기"><i class="fa-solid fa-xmark"></i></button>` : ""}
      <span class="crafter-timer__bar"></span>`;
    el.querySelector(".crafter-timer__stop")?.addEventListener("click", () => stopTimer(t.id));
    slot.append(el);
  }
  update();
}

function update() {
  const now = serverNow();
  for (const t of timers.values()) {
    const el = document.querySelector(`.crafter-timer[data-id="${t.id}"]`);
    const left = t.end - now;
    if (el) {
      el.querySelector(".crafter-timer__clock").textContent = formatClock(left);
      el.style.setProperty("--p", String(Math.max(0, Math.min(1, left / t.total))));
      el.classList.toggle("is-low", left > 0 && left <= Math.min(10000, t.total * 0.2));
    }
    if (left <= 0 && !t.done) finish(t, el);
  }
}

function finish(t, el) {
  t.done = true;
  el?.classList.add("is-done");
  if (opts().sound !== false) playSound("sounds/notify.wav", 0.8);
  toast({ icon: "fa-solid fa-bell", tone: "info", title: `시간 끝: ${t.label}`, duration: 6000 });
  setTimeout(() => removeTimer(t.id), 8000);
}

/* ───────── 기능 정의 ───────── */

export const timerFeature = {
  setup() {
    onSocket("timer", p => {
      if (!isEnabled(FEATURE)) return;
      if (p.op === "start" && p.timer) addTimer(p.timer);
      else if (p.op === "stop") removeTimer(p.id);
    });
    registerToolEntry({ feature: FEATURE, icon: "fa-solid fa-stopwatch", title: "타이머", sub: "모두 또는 나만 보는 카운트다운", open: startTimerDialog });
  },
  enable() { whenReady(() => { refreshToolsButton(); render(); }); },
  disable() {
    whenReady(() => {
      for (const id of [...timers.keys()]) removeTimer(id);
      refreshToolsButton();
    });
  }
};
