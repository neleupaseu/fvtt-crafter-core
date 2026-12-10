import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { getRuleProfile, diceRuleFor, PROFILE_CHANGED } from "../api/rule-profiles.mjs";
import { esc, confirmBox } from "../ui/overlay.mjs";
import { floatingWindow, bringToFront } from "../ui/window.mjs";
import { registerRecordEntry, refreshRecordsButton } from "./records.mjs";

/**
 * 주사위 통계: 채팅에 올라온 굴림을 사람별·주사위 면수별로 모아 평균, 최대/최소 횟수, 분포를 보여 준다.
 * 접속한 GM 한 명이 기록한다(모두의 굴림이 한 곳에 모이도록). 비공개(블라인드) 굴림은 세지 않는다.
 */
const FEATURE = "dice-stats";
const SETTING = "diceStats";
const opts = () => getFeatureState(FEATURE).options;
const isLeader = () => (game.users.activeGM ?? game.users.find(u => u.isGM && u.active))?.id === game.user.id;
const empty = () => ({ since: Date.now(), users: {} });

let buffer = [];
let flushTimer = null;
let win = null;
let view = { range: "session", faces: null };

export const diceStatsFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, {
      scope: "world", config: false, type: Object, default: { session: empty(), total: empty() },
      onChange: () => renderWindow()
    });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-dice-d20", title: "주사위 통계", sub: "굴림 기록과 오늘의 운", open: openDiceStats });
    Hooks.on("createChatMessage", msg => { if (isEnabled(FEATURE) && isLeader()) collect(msg); });
    Hooks.on(PROFILE_CHANGED, () => renderWindow());
  },
  enable() { refreshRecordsButton(); },
  disable() { win?.close(); refreshRecordsButton(); }
};

/* ═══════════════ 기록 ═══════════════ */

function collect(msg) {
  const rolls = msg.rolls ?? [];
  if (!rolls.length || msg.blind) return;
  const userId = msg.author?.id ?? msg.user?.id ?? msg.author;
  if (!userId) return;
  const dice = [];
  for (const roll of rolls) {
    for (const die of roll.dice ?? []) {
      const faces = Number(die.faces);
      if (!faces) continue;
      for (const r of die.results ?? []) if (r.active !== false && !r.discarded) dice.push([faces, Number(r.result)]);
    }
  }
  if (!dice.length) return;
  buffer.push({ userId, dice });
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 1500);
}

async function flush() {
  if (!buffer.length) return;
  const data = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? {});
  data.session ??= empty(); data.total ??= empty();
  for (const { userId, dice } of buffer) {
    for (const bucket of [data.session, data.total]) {
      const u = bucket.users[userId] ??= { rolls: 0, dice: {} };
      u.rolls++;
      for (const [faces, v] of dice) {
        const d = u.dice[faces] ??= { n: 0, sum: 0, hi: 0, lo: 0, hist: {} };
        d.n++; d.sum += v;
        if (v === faces) d.hi++;
        if (v === 1) d.lo++;
        d.hist[v] = (d.hist[v] ?? 0) + 1;
      }
    }
  }
  buffer = [];
  await game.settings.set(MODULE_ID, SETTING, data);
}

async function reset(which) {
  const data = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? {});
  data.session = empty();
  if (which === "all") data.total = empty();
  await game.settings.set(MODULE_ID, SETTING, data);
}

/* ═══════════════ 화면 ═══════════════ */

export function openDiceStats() {
  if (!game.user.isGM && opts().playersView === false) return ui.notifications.warn("GM이 주사위 통계를 비공개로 해 두었어요.");
  if (win?.el.isConnected) { bringToFront(win.el); return renderWindow(); }
  win = floatingWindow({ id: "crafter-dice", title: "주사위 통계", icon: "fa-solid fa-dice-d20", className: "crafter-dice", w: 560, h: 560,
    onClose: () => { win = null; } });
  // 내용만큼만 높이를 잡는다 (사람이 많으면 화면 80%까지 늘고 그 뒤로는 스크롤)
  win.el.style.height = "auto";
  win.el.style.maxHeight = "80vh";
  win.body.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.range) view.range = b.dataset.range;
    if (b.dataset.faces) view.faces = Number(b.dataset.faces);
    if (b.dataset.profile != null) return (await import("../tools/profile-editor.mjs")).openProfileEditor();
    if (b.dataset.reset) {
      const all = b.dataset.reset === "all";
      const ok = await confirmBox({ title: all ? "전체 기록 지우기" : "새 세션 시작", icon: all ? "fa-solid fa-trash" : "fa-solid fa-rotate",
        text: all ? "이번 세션과 전체 누적 기록을 모두 지울까요?" : "이번 세션 기록을 비우고 새로 시작할까요? 전체 누적 기록은 남아요.",
        confirmLabel: all ? "모두 지우기" : "새로 시작", danger: all });
      if (ok) await reset(all ? "all" : "session");
    }
    renderWindow();
  });
  renderWindow();
}

function renderWindow() {
  if (!win?.el.isConnected) return;
  const data = game.settings.get(MODULE_ID, SETTING) ?? {};
  const bucket = data[view.range] ?? empty();
  const facesSet = new Set();
  for (const u of Object.values(bucket.users)) Object.keys(u.dice).forEach(f => facesSet.add(Number(f)));
  const faces = [...facesSet].sort((a, b) => a - b);
  if (!faces.includes(view.faces)) view.faces = faces.includes(20) ? 20 : faces.includes(100) ? 100 : faces.at(-1) ?? null;
  const f = view.faces;
  const profile = getRuleProfile();
  const rule = diceRuleFor(f ?? 20, profile);
  const lowGood = rule.dir === "low";
  const countIn = (d, o) => Object.entries(d.hist).reduce((a, [v, c]) => a + (Number(v) >= o.min && Number(v) <= o.max ? c : 0), 0);

  const rows = Object.entries(bucket.users).map(([uid, u]) => {
    const d = u.dice[f];
    const user = game.users.get(uid);
    if (!d || !user) return null;
    const avg = d.sum / d.n, exp = (f + 1) / 2;
    const luck = ((lowGood ? exp - avg : avg - exp) / (f / 2)) * 100;   // -100 ~ +100
    return { uid, name: user.name, color: user.color?.css ?? String(user.color), d, avg, luck };
  }).filter(Boolean).sort((a, b) => b.d.n - a.d.n);

  const eligible = rows.filter(r => r.d.n >= 5);
  const lucky = eligible.length > 1 ? eligible.reduce((a, b) => (b.luck > a.luck ? b : a)) : null;
  const cursed = eligible.length > 1 ? eligible.reduce((a, b) => (b.luck < a.luck ? b : a)) : null;

  const hist = d => {
    const bins = f <= 20 ? f : 10;
    const counts = Array(bins).fill(0);
    for (const [v, c] of Object.entries(d.hist)) counts[Math.min(bins - 1, Math.floor((Number(v) - 1) / (f / bins)))] += c;
    const max = Math.max(...counts, 1);
    return `<div class="crafter-dice__hist" title="${f <= 20 ? "눈별" : "10칸 구간별"} 분포">${counts.map((c, i) =>
      `<span style="--h:${Math.round((c / max) * 100)}%" title="${f <= 20 ? i + 1 : `${i * (f / bins) + 1}~${(i + 1) * (f / bins)}`}: ${c}회"></span>`).join("")}</div>`;
  };

  const since = new Date(bucket.since ?? Date.now()).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  win.body.innerHTML = `
    <div class="crafter-dice__bar">
      <div class="crafter-seg">
        <button type="button" data-range="session" class="${view.range === "session" ? "is-active" : ""}">이번 세션</button>
        <button type="button" data-range="total" class="${view.range === "total" ? "is-active" : ""}">전체 누적</button>
      </div>
      <div class="crafter-seg">${faces.map(x => `<button type="button" data-faces="${x}" class="${x === f ? "is-active" : ""}">d${x}</button>`).join("") || ""}</div>
    </div>
    <p class="crafter-dice__since">${since}부터 · <i class="fa-solid fa-scale-balanced"></i> ${esc(profile.label)} · ${esc(rule.label)} ${lowGood ? "낮을수록 좋음" : "높을수록 좋음"}
      ${game.user.isGM ? `<button type="button" class="cc-link" data-profile>판정 기준 바꾸기</button>` : ""}</p>
    ${lucky && cursed && lucky !== cursed ? `<div class="crafter-dice__awards">
      <div class="is-lucky">🍀 <strong>${esc(lucky.name)}</strong><small>오늘의 행운아</small></div>
      <div class="is-cursed">💀 <strong>${esc(cursed.name)}</strong><small>주사위의 저주</small></div></div>` : ""}
    ${rows.length ? `<table class="crafter-dice__table">
      <thead><tr><th>이름</th><th>굴림</th><th>평균</th>${rule.outcomes.map(o => `<th class="tone-${o.tone}" title="${o.min === o.max ? o.min : `${o.min}~${o.max}`}">${esc(o.label)}</th>`).join("")}<th>분포</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td><span class="crafter-dice__name" style="--user-color:${r.color}">${esc(r.name)}</span></td>
        <td>${r.d.n}</td>
        <td><strong>${r.avg.toFixed(1)}</strong> <small class="${r.luck >= 0 ? "is-up" : "is-down"}">${r.luck >= 0 ? "▲" : "▼"}${Math.abs(r.luck).toFixed(0)}%</small></td>
        ${rule.outcomes.map(o => `<td class="tone-${o.tone}">${countIn(r.d, o)}</td>`).join("")}
        <td>${hist(r.d)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="crafter-dice__empty"><i class="fa-solid fa-dice"></i><br>아직 기록된 굴림이 없어요.<br><small>GM이 접속해 있을 때 채팅에 올라온 굴림을 모아요.</small></p>`}
    <p class="crafter-dice__hint">평균 옆 ▲▼는 기대값보다 얼마나 운이 좋았는지예요. 5번 이상 굴린 사람끼리 행운아를 뽑아요.</p>
    ${game.user.isGM ? `<div class="crafter-dice__gm"><button type="button" data-reset="session"><i class="fa-solid fa-flag-checkered"></i> 새 세션 시작</button>
      <button type="button" data-reset="all"><i class="fa-solid fa-trash"></i> 전체 지우기</button></div>` : ""}`;
}
