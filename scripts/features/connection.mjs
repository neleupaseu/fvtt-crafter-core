import { isEnabled, getFeatureState } from "./registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { esc, dockSlot, cornerSlot, cleanupDock, toast, playSound, whenReady } from "../ui/overlay.mjs";

const FEATURE = "connection-status";
const INTERVAL = 15000;   // 모두가 서로에게 보내니 너무 잦지 않게
const STALE = 50000;

const latency = new Map();   // userId → { ms, at }
let timer = null;

/** 서버까지 왕복 지연(ms). 코어 GameTime의 평균 단방향 지연 × 2 */
async function measure() {
  try { await game.time.sync?.(); } catch { /* 무시 */ }
  const oneWay = game.time?.averageLatency;
  return Number.isFinite(oneWay) ? Math.round(oneWay * 2) : null;
}

async function beat() {
  const ms = await measure();
  if (ms == null) return;
  emitSocket("latency", { userId: game.user.id, ms });
}

const level = ms => ms == null ? "unknown" : ms < 100 ? "good" : ms < 250 ? "fair" : "poor";

export const connectionFeature = {
  setup() {
    onSocket("latency", ({ userId, ms }) => {
      latency.set(userId, { ms, at: Date.now() });
      if (isEnabled(FEATURE)) render();
    });
    Hooks.on("userConnected", (user, connected) => {
      if (!connected) latency.delete(user.id);
      if (!isEnabled(FEATURE)) return;
      render();
      if (game.user.isGM && getFeatureState(FEATURE).options.notifyGM && user.id !== game.user.id) {
        toast({
          icon: connected ? "fa-solid fa-plug-circle-check" : "fa-solid fa-plug-circle-xmark",
          tone: connected ? "good" : "poor",
          title: connected ? `${user.name}님이 접속했어요` : `${user.name}님의 연결이 끊겼어요`,
          duration: 5000
        });
        if (!connected && getFeatureState(FEATURE).options.sound) playSound("sounds/notify.wav", 0.4);
      }
    });
  },
  enable() {
    whenReady(() => {
      if (!isEnabled(FEATURE) || timer) return;
      mount();
      beat();
      timer = setInterval(() => { beat(); render(); }, INTERVAL);
    });
  },
  disable() {
    clearInterval(timer);
    timer = null;
    document.getElementById("crafter-conn")?.closest(".crafter-dock__item")?.remove();
    cleanupDock();
  }
};

function mount() {
  if (document.getElementById("crafter-conn")) return render();
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-conn" class="crafter-conn" aria-label="접속 상태"></button>
    <div class="crafter-conn__pop" role="tooltip"></div>`;
  cornerSlot().append(item);
  render();
}

function render() {
  const pill = document.getElementById("crafter-conn");
  if (!pill) return;
  const now = Date.now();
  const fresh = id => { const l = latency.get(id); return l && now - l.at < STALE ? l.ms : null; };
  const mine = fresh(game.user.id);
  const online = game.users.filter(u => u.active);
  pill.className = `crafter-conn lv-${level(mine)}`;
  pill.innerHTML = `<i class="fa-solid fa-signal"></i><b>${mine ?? "–"}</b><small>ms</small>
    <span class="crafter-conn__sep"></span><i class="fa-solid fa-user"></i><b>${online.length}</b>`;
  const pop = pill.parentElement.querySelector(".crafter-conn__pop");
  pop.innerHTML = `<div class="crafter-conn__head">접속 중 ${online.length}명</div>` + online.map(u => {
    const ms = fresh(u.id);
    return `<div class="crafter-conn__row lv-${level(ms)}">
      <span class="crafter-conn__dot" style="background:${esc(u.color?.css ?? u.color ?? "#888")}"></span>
      <span class="crafter-conn__name">${esc(u.name)}${u.isGM ? " (GM)" : ""}</span>
      <span class="crafter-conn__ms">${ms == null ? "측정 중" : `${ms}ms`}</span></div>`;
  }).join("");
}
