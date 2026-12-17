import { MODULE_ID } from "../constants.mjs";
import { isEnabled } from "./registry.mjs";
import { esc, whenReady, toast } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { evaluate } from "./calculator.mjs";
import { getRuleProfile, diceRuleFor } from "../api/rule-profiles.mjs";
import { listRulesets } from "../api/rulesets.mjs";
import { registerToolEntry, refreshToolsButton } from "./tools-menu.mjs";
import { registerChatBarButton, refreshChatBar } from "./chat-tools.mjs";
import { chatInputRoots, chatInput } from "../ui/chat-input.mjs";

/**
 * 채팅 팔레트 (코코포리아 방식)
 * 캐릭터마다 여러 줄의 수식을 적어 두고, 누르면 바로 굴리거나 채팅으로 보낸다. 액터 플래그에 저장한다.
 *
 * 한 줄 문법
 *   (룰 전용 문법, 예: 크툴루의 CC<=70은 룰 모듈이 registerPaletteSyntax로 붙인다)
 *   1d100<={SAN} 이성 판정   일반 주사위 + 비교 (<=, >=, <, >, =)
 *   2d6+{DB} 피해            그냥 굴림
 *   S로 시작                 비밀 굴림 (GM에게만)  예: SCC<=50
 *   /w GM 안녕               / 로 시작하면 채팅 명령 그대로
 *   그 밖의 글               캐릭터 이름으로 채팅
 *   //이름=값                변수 정의 (버튼으로 안 보임). {이름}으로 쓴다
 * {이름}은 팔레트 변수 → 룰 모듈이 알려 주는 값 → 시트 값(아이템 이름, 데이터 경로) 순서로 찾는다.
 * 코어는 범용 문법만 안다. 룰마다 다른 판정·시트 읽기는 룰 모듈 몫이다.
 */
const FEATURE = "chat-palette";
const FLAG = "palette";
const resolvers = [];
let win = null;
let state = { actorId: null, editing: false, filter: "" };

/** 룰 모듈이 {이름} 값을 알려 줄 때 쓴다: fn(actor, name) → 숫자/문자 또는 undefined */
export function registerPaletteResolver(fn) { if (typeof fn === "function") resolvers.push(fn); }

/**
 * 룰 전용 문법 (예: 크툴루의 CC<=70). 코어 문법보다 먼저 본다.
 * { id, icon?, parse(text) → 객체|null, run(ctx) }  ctx = { actor, parsed, speaker, secret, judge, card, modeOptions, evaluate }
 */
const syntaxes = [];
export function registerPaletteSyntax(def) { if (def?.id && def.parse && def.run) syntaxes.push(def); }

/* ═══════════════ 값 찾기 ═══════════════ */

const norm = s => String(s ?? "").replace(/\s+/g, "").toLowerCase();

function systemValue(actor, name) {
  const key = norm(name);
  const sys = actor.system ?? {};
  // 아이템 이름 (기능·주문 등)
  const item = actor.items?.find(i => norm(i.name) === key);
  if (item) {
    const v = item.value ?? item.system?.value ?? item.system?.rank ?? item.system?.base;
    if (v != null && typeof v !== "object") return v;
  }
  // 경로로 직접: {system.attribs.san.value} 또는 {attribs.san.value}
  const byPath = foundry.utils.getProperty(actor, name) ?? foundry.utils.getProperty(sys, name);
  if (byPath != null && typeof byPath !== "object") return byPath;
  if (byPath?.value != null && typeof byPath.value !== "object") return byPath.value;
  return undefined;
}

function resolveVar(actor, name, vars, depth = 0) {
  if (depth > 5) return undefined;
  if (Object.hasOwn(vars, name)) return substitute(actor, vars[name], vars, depth + 1).text;
  for (const fn of resolvers) { try { const v = fn(actor, name); if (v != null) return v; } catch { /* */ } }
  for (const rs of listRulesets()) { try { const v = rs.paletteValue?.(actor, name); if (v != null) return v; } catch { /* */ } }
  return actor ? systemValue(actor, name) : undefined;
}

/** {이름}을 값으로 바꾼다 */
export function substitute(actor, text, vars = {}, depth = 0) {
  const missing = [];
  const out = String(text).replace(/\{([^{}]+)\}/g, (m, name) => {
    const v = resolveVar(actor, name.trim(), vars, depth);
    if (v == null || v === "") { missing.push(name.trim()); return m; }
    return String(v);
  });
  return { text: out, missing };
}

/* ═══════════════ 팔레트 읽기 ═══════════════ */

export function parsePalette(text) {
  const vars = {};
  const lines = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const v = /^\/\/\s*([^=]+?)\s*=\s*(.*)$/.exec(line);
    if (v) { vars[v[1]] = v[2]; continue; }
    lines.push(line);
  }
  return { vars, lines };
}

const CMP = { "<=": (a, b) => a <= b, ">=": (a, b) => a >= b, "<": (a, b) => a < b, ">": (a, b) => a > b, "=": (a, b) => a === b };

/** 한 줄을 실행할 수 있는 모양으로 나눈다 */
export function parseLine(line) {
  let s = line, secret = false;
  if (s.startsWith("/")) return { kind: "command", text: s };
  // 맨 앞 S = 비밀 굴림 (뒤에 오는 것이 주사위식이거나 룰 문법일 때만)
  const rest = s.slice(1);
  if (s.startsWith("S") && (/^(\d*[dD]\d|\()/.test(rest) || syntaxes.some(x => x.parse(rest)))) { secret = true; s = rest; }
  for (const x of syntaxes) {
    const parsed = x.parse(s);
    if (parsed) return { kind: "custom", syntax: x, parsed, secret };
  }
  let m = /^(.*?\d*[dD]\d.*?)\s*(<=|>=|<|>|=)\s*([^\s]+)\s*(.*)$/.exec(s);
  if (m && /^[0-9dDkKhHlLx+\-*/(). {}a-zA-Z가-힣_]+$/.test(m[1])) return { kind: "check", formula: m[1].trim(), cmp: m[2], target: m[3], label: m[4], secret };
  m = /^(\d*[dD]\d[0-9dDkKhHlLx+\-*/(). {}]*?)(?:\s+(.+))?$/.exec(s);
  if (m) return { kind: "roll", formula: m[1].trim(), label: m[2] ?? "", secret };
  return { kind: "text", text: line };
}

/* ═══════════════ 판정 ═══════════════ */

/** 결과 이름: 룰 프로필의 특수 구간(대성공 등) → 등급(어려운 성공 등) → 성공/실패 */
export function judge(natural, faces, total, cmp, target) {
  const ok = CMP[cmp]?.(total, target);
  let special = null;
  if (natural != null) {
    const rule = diceRuleFor(faces);
    const hit = rule.generic ? null : rule.outcomes.find(o => natural >= o.min && natural <= o.max);
    if (hit) special = { label: hit.label, tone: hit.tone === "good" ? "good" : "bad" };
  }
  if (special) return special;
  if (ok && cmp === "<=") {
    const levels = getRuleProfile().levels ?? [];
    const lv = [...levels].sort((a, b) => b.div - a.div).find(l => total <= Math.floor(target / l.div));
    if (lv) return { label: lv.label, tone: "good" };
  }
  return ok ? { label: "성공", tone: "good" } : { label: "실패", tone: "bad" };
}

function speakerFor(actor) {
  return ChatMessage.getSpeaker(actor ? { actor } : {});
}

function modeOptions(secret) {
  return secret ? { rollMode: "gmroll", messageMode: "gm" } : {};
}

function card({ label, line, target, cmp, result, detail }) {
  return `<div class="crafter-palette-card">
    ${label ? `<div class="crafter-palette-card__label">${esc(label)}</div>` : ""}
    <div class="crafter-palette-card__line">${esc(line)}${target != null ? ` <span>(${esc(cmp)} ${esc(target)})</span>` : ""}</div>
    ${detail ? `<div class="crafter-palette-card__detail">${esc(detail)}</div>` : ""}
    ${result ? `<div class="crafter-palette-card__result tone-${result.tone}">${esc(result.label)}</div>` : ""}
  </div>`;
}

/** 한 줄 실행 */
export async function runLine(actor, rawLine, vars = {}) {
  if (!rawLine?.trim()) return;
  const { text: line, missing } = substitute(actor, rawLine, vars);
  if (missing.length) {
    toast({ icon: "fa-solid fa-circle-question", tone: "away", title: "값을 찾지 못했어요", body: `${missing.map(n => `{${n}}`).join(", ")} — 팔레트에 //${missing[0]}=값 으로 정해 주세요.` });
    return;
  }
  const p = parseLine(line);
  const speaker = speakerFor(actor);
  try {
    if (p.kind === "command") return ui.chat?.processMessage?.(p.text);
    if (p.kind === "text") return ChatMessage.create({ content: `<p>${esc(p.text)}</p>`, speaker });
    if (p.kind === "custom") return p.syntax.run({ actor, parsed: p.parsed, speaker, secret: p.secret, judge, card, modeOptions, evaluate });
    const roll = await new Roll(p.formula).evaluate();
    const die = roll.dice.length === 1 && roll.dice[0].results.length === 1 ? roll.dice[0] : null;
    if (p.kind === "check") {
      const target = evaluate(p.target);
      const result = judge(die?.total ?? null, die?.faces, roll.total, p.cmp, target);
      const flavor = card({ label: p.label, line: p.formula, target, cmp: p.cmp.replace("<=", "≤").replace(">=", "≥"), result });
      return roll.toMessage({ speaker, flavor }, modeOptions(p.secret));
    }
    return roll.toMessage({ speaker, flavor: card({ label: p.label, line: p.formula }) }, modeOptions(p.secret));
  } catch (err) {
    console.warn("crafter-core | 채팅 팔레트", err);
    toast({ icon: "fa-solid fa-triangle-exclamation", tone: "x", title: "이 줄을 굴리지 못했어요", body: `${rawLine} — ${err.message}` });
  }
}

/** 채팅 입력칸에 넣기 (고쳐서 보내고 싶을 때) */
function putInChat(actor, rawLine, vars) {
  const { text } = substitute(actor, rawLine, vars);
  const ci = chatInputRoots().map(r => chatInput(r)).find(Boolean);
  if (!ci) return;
  ci.value = text;
  ci.focus();
}

/* ═══════════════ 창 ═══════════════ */

const paletteOf = actor => actor?.getFlag(MODULE_ID, FLAG) ?? "";

function candidates() {
  const ctrl = globalThis.canvas?.tokens?.controlled?.map(t => t.actor).filter(Boolean) ?? [];
  const mine = game.user.character ? [game.user.character] : [];
  const owned = game.actors?.filter(a => a.isOwner) ?? [];
  const seen = new Set();
  return [...ctrl, ...mine, ...owned.filter(a => paletteOf(a)), ...owned].filter(a => !seen.has(a.id) && seen.add(a.id));
}

function currentActor() {
  const list = candidates();
  return list.find(a => a.id === state.actorId) ?? list[0] ?? null;
}

export function openPalette() {
  if (!isEnabled(FEATURE)) return;
  if (win?.el.isConnected) { render(); return; }
  win = floatingWindow({ id: "crafter-palette", title: "채팅 팔레트", icon: "fa-solid fa-list-ul", className: "cc-ui crafter-palette", w: 340, h: 480,
    x: Math.max(20, window.innerWidth - 340 - 330), y: 120, onClose: () => { win = null; } });
  win.body.addEventListener("click", onClick);
  win.body.addEventListener("change", ev => {
    if (ev.target.matches("[data-actor]")) { state.actorId = ev.target.value; state.editing = false; render(); }
  });
  win.body.addEventListener("input", ev => {
    if (ev.target.matches("[data-filter]")) { state.filter = ev.target.value; renderList(); }
  });
  render();
}

function render() {
  if (!win?.el.isConnected) return;
  const actor = currentActor();
  state.actorId = actor?.id ?? null;
  const list = candidates();
  const canEdit = !!actor?.isOwner;
  const head = `<div class="cc-row crafter-palette__head">
      <select data-actor aria-label="캐릭터">${list.map(a => `<option value="${a.id}" ${a.id === actor?.id ? "selected" : ""}>${esc(a.name)}${paletteOf(a) ? "" : " (비어 있음)"}</option>`).join("") || `<option>캐릭터 없음</option>`}</select>
      ${canEdit ? `<button type="button" data-edit class="${state.editing ? "is-primary" : ""}" title="${state.editing ? "편집 닫기" : "팔레트 편집"}"><i class="fa-solid ${state.editing ? "fa-check" : "fa-pen"}"></i></button>` : ""}
    </div>`;
  if (!actor) {
    win.body.innerHTML = `<div class="cc-section">${head}<p class="cc-hint">팔레트를 쓸 캐릭터가 없어요. 내 캐릭터를 정하거나 토큰을 선택해 주세요.</p></div>`;
    return;
  }
  if (state.editing) {
    win.body.innerHTML = `<div class="cc-section crafter-palette__edit">${head}
      <textarea data-text spellcheck="false" aria-label="채팅 팔레트 (한 줄에 하나씩)" placeholder="한 줄에 하나씩 적어요.&#10;1d100<=60 회피&#10;1d20+{근접} 공격&#10;2d6+{DB} 피해&#10;S1d100<=50 몰래 듣기&#10;//DB=1">${esc(paletteOf(actor))}</textarea>
      <p class="cc-hint">한 줄에 하나씩: <b>1d100&lt;=60 회피</b>, <b>2d6+3 피해</b>, 맨 앞 <b>S</b>는 비밀 굴림, <b>/명령</b>, 그냥 대사. <b>//이름=값</b>은 변수, <b>{이름}</b>에는 변수나 아이템 이름·시트 경로를 쓰면 값이 들어가요. 룰 전용 문법(예: 크툴루 CC)은 룰 모듈이 더해요.</p>
    </div>
    <div class="cc-footer"><button type="button" data-cancel>취소</button><button type="button" class="is-primary" data-save><i class="fa-solid fa-floppy-disk"></i> 저장</button></div>`;
    win.body.querySelector("[data-text]").focus();
    return;
  }
  win.body.innerHTML = `<div class="cc-section crafter-palette__view">${head}
      <input type="search" data-filter placeholder="찾기" value="${esc(state.filter)}" aria-label="팔레트에서 찾기">
      <ul class="crafter-palette__list" data-list></ul>
      <p class="cc-hint">누르면 바로 굴려요. <i class="fa-solid fa-keyboard"></i>를 누르면 채팅 입력칸에 넣어 고쳐 보낼 수 있어요.</p>
    </div>`;
  renderList();
}

function renderList() {
  const ul = win?.body.querySelector("[data-list]");
  if (!ul) return;
  const actor = currentActor();
  const { vars, lines } = parsePalette(paletteOf(actor));
  const f = norm(state.filter);
  const shown = lines.map((l, i) => ({ l, i })).filter(({ l }) => !f || norm(l).includes(f));
  ul.innerHTML = shown.map(({ l, i }) => {
    const { text, missing } = substitute(actor, l, vars);
    const p = parseLine(text);
    const icon = p.kind === "custom" ? (p.syntax.icon ?? "fa-dice-d20") : { check: "fa-dice-d20", roll: "fa-dice", command: "fa-terminal", text: "fa-comment" }[p.kind];
    return `<li class="${missing.length ? "is-missing" : ""}"><button type="button" class="crafter-palette__run" data-run="${i}" title="${esc(text)}">
        <i class="fa-solid ${icon}"></i><span>${esc(l)}</span>${p.secret ? `<i class="fa-solid fa-eye-slash" title="비밀 굴림"></i>` : ""}</button>
      <button type="button" class="crafter-palette__put" data-put="${i}" title="채팅 입력칸에 넣기"><i class="fa-solid fa-keyboard"></i></button></li>`;
  }).join("") || `<li class="crafter-palette__empty">${lines.length ? "찾는 줄이 없어요." : "팔레트가 비어 있어요. ✎ 버튼으로 줄을 적어 주세요."}</li>`;
}

async function onClick(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  const actor = currentActor();
  if (b.hasAttribute("data-edit")) {
    if (state.editing) await saveText(actor);
    state.editing = !state.editing;
    return render();
  }
  if (b.hasAttribute("data-cancel")) { state.editing = false; return render(); }
  if (b.hasAttribute("data-save")) { await saveText(actor); state.editing = false; return render(); }
  const { vars, lines } = parsePalette(paletteOf(actor));
  if (b.dataset.run != null) {
    const line = lines[Number(b.dataset.run)];
    if (ev.shiftKey) return putInChat(actor, line, vars);
    b.classList.add("is-busy");
    await runLine(actor, line, vars);
    b.classList.remove("is-busy");
  } else if (b.dataset.put != null) putInChat(actor, lines[Number(b.dataset.put)], vars);
}

async function saveText(actor) {
  const ta = win?.body.querySelector("[data-text]");
  if (!ta || !actor?.isOwner) return;
  await actor.setFlag(MODULE_ID, FLAG, ta.value.replace(/\r\n/g, "\n"));
}

/* ═══════════════ 기능 정의 ═══════════════ */

export const chatPaletteFeature = {
  setup() {
    registerToolEntry({ feature: FEATURE, icon: "fa-solid fa-list-ul", title: "채팅 팔레트", sub: "캐릭터별 판정 줄, 누르면 굴림", open: openPalette });
    registerChatBarButton({ id: "crafter-palette-btn", feature: FEATURE, icon: "fa-solid fa-list-ul", tooltip: "채팅 팔레트 (Alt+P)", onClick: openPalette });
    Hooks.on("updateActor", (actor, change) => {
      if (win?.el.isConnected && actor.id === state.actorId && !state.editing) renderList();
    });
    Hooks.on("controlToken", () => { if (win?.el.isConnected && !state.editing) { state.actorId = null; render(); } });
  },
  enable() { whenReady(() => { refreshToolsButton(); refreshChatBar(); }); },
  disable() { whenReady(() => { win?.close(); win = null; refreshToolsButton(); refreshChatBar(); }); }
};
