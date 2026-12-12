import { getFeatureState } from "../registry.mjs";
import { findPortrait } from "../chat-portrait.mjs";
import { esc } from "../../ui/overlay.mjs";
import { on, flagOf, isDM, letterAvatar, imgAvatar, userColor, clock, fullTime } from "./shared.mjs";
import { tabOf } from "./tabs.mjs";

/**
 * 메시지 모양 (코코포리아식)
 *  - 왼쪽 아바타 칸 + 오른쪽 "이름 시간 / 본문", 상자 대신 얇은 구분선
 *  - 시스템 메시지(캐릭터 없는 알림)는 아바타·이름 없이 흐린 한 줄
 *  - 주사위는 "(식) ＞ 눈[…] ＞ 합계 ＞ 결과" 한 줄, 누르면 원래 상세가 펼쳐짐
 *  - 공개 범위는 이름 옆 아이콘+글자 표시(GM만·블라인드·나만). 배경색은 바꾸지 않음
 *  - GM이 고른 배경색(flags.crafter-core.bg)은 그 메시지에만 칠함
 *  - 시간은 "오후 8:12", 마우스를 올리면 전체 날짜. 복사·삭제 단추는 마우스를 올릴 때만
 */

const HEX = /^#[0-9a-f]{3,8}$/i;

const portraitOpts = () => getFeatureState("chat-portrait")?.options ?? { source: "actor", userAvatar: true };

/** 캐릭터 없이 GM·모듈이 남긴 알림 줄 */
export function isSystem(message) {
  if (flagOf(message, "system")) return true;
  const sp = message.speaker ?? {};
  return !sp.actor && !sp.token && !sp.alias && !message.author;
}

function scopeChip(message) {
  if (message.blind) return { icon: "fa-eye-slash", label: "블라인드" };
  const w = message.whisper ?? [];
  if (!w.length) return null;
  const authorId = message.author?.id;
  if (w.every(id => game.users.get(id)?.isGM)) return { icon: "fa-user-secret", label: "GM만" };
  if (w.length === 1 && w[0] === authorId) return { icon: "fa-user", label: "나만" };
  return { icon: "fa-comment-dots", label: "귓속말" };
}

/* ───────── 주사위 한 줄 ───────── */

function diceText(roll) {
  const parts = [];
  for (const d of roll.dice ?? []) {
    const vals = (d.results ?? []).filter(r => r.active !== false).map(r => r.result);
    if (vals.length) parts.push(vals.length > 1 ? `${vals.reduce((a, b) => a + b, 0)}[${vals.join(",")}]` : String(vals[0]));
  }
  return parts.join("+");
}

function outcomeOf(content) {
  const pal = content.querySelector(".crafter-palette-card__result");
  if (pal) return { label: pal.textContent.trim(), tone: pal.classList.contains("tone-good") ? "good" : "bad" };
  const total = content.querySelector(".dice-total");
  if (total?.classList.contains("critical")) return { label: "대성공", tone: "good" };
  if (total?.classList.contains("fumble")) return { label: "대실패", tone: "bad" };
  if (total?.classList.contains("success")) return { label: "성공", tone: "good" };
  if (total?.classList.contains("failure")) return { label: "실패", tone: "bad" };
  return null;
}

/**
 * 시스템 판정 요약(CoC7 등)은 머리줄의 flavor에 "회피 · 1d100 (≤ 60) · 실패"처럼 들어 있다.
 * 글자만 읽어서 이름·목표값·결과를 뽑는다(판정 기준을 계산하지 않고 카드에 적힌 결과를 옮긴다).
 */
const OUTCOME_RE = /(대성공|대실패|극단적\s*성공|어려운\s*성공|보통\s*성공|성공|실패|Critical(?:\s+Success)?|Fumble|Extreme\s+Success|Hard\s+Success|Regular\s+Success|Success|Failure)/i;
function flavorSummary(root) {
  const fl = root?.querySelector(".flavor-text");
  const text = fl?.textContent.replace(/\s+/g, " ").trim() ?? "";
  const f = /(\d*d\d+)/i.exec(text);
  if (!fl || !f) return null;
  const t = /\(\s*(≤|<=|<|≥|>=|>)\s*(\d+)\s*\)/.exec(text);
  const o = OUTCOME_RE.exec(text.slice(f.index));
  const label = text.slice(0, f.index).replace(/[·:\-–]\s*$/, "").trim();
  if (!t && !o) return null;
  const op = t ? ({ "≤": "<=", "≥": ">=" }[t[1]] ?? t[1]) : "";
  return { el: fl, label, target: t ? `${op}${t[2]}` : "", outcome: o ? o[1].replace(/\s+/g, " ") : "" };
}

function rollLine(message, content, root) {
  const rolls = message.rolls ?? [];
  const boxes = content.querySelectorAll(".dice-roll");
  if (!rolls.length || !boxes.length || content.querySelector(".cc-roll")) return;
  // 팔레트 카드: 이름 줄은 남기고 나머지(식·결과)는 한 줄로 합친다
  const card = content.querySelector(".crafter-palette-card");
  const label = card?.querySelector(".crafter-palette-card__label")?.textContent.trim() ?? "";
  const target = card?.querySelector(".crafter-palette-card__line span")?.textContent.trim().replace(/^\(|\)$/g, "") ?? "";
  const fs = card ? null : flavorSummary(root);
  let out = outcomeOf(content);
  if (!out && fs?.outcome) out = { label: fs.outcome, tone: /실패|fail|fumble/i.test(fs.outcome) ? "bad" : "good" };
  const label2 = label || fs?.label || "";
  const target2 = target || fs?.target || "";
  const lines = rolls.map((roll, i) => {
    const formula = `${roll.formula ?? ""}${i === 0 && target2 ? target2.replace("≤", "<=").replace("≥", ">=").replace(/\s+/g, "") : ""}`;
    const seg = [`(${formula.toUpperCase()})`];
    const dt = diceText(roll);
    if (dt && dt !== String(roll.total)) seg.push(dt);
    seg.push(String(roll.total));
    if (i === 0 && out) seg.push(out.label);
    return seg.map(esc).join(" ＞ ");
  });
  const wrap = document.createElement("div");
  wrap.className = `cc-roll${out ? ` tone-${out.tone}` : ""}`;
  wrap.innerHTML = `${label2 ? `<div class="cc-roll__label">${esc(label2)}</div>` : ""}
    <button type="button" class="cc-roll__line" aria-expanded="false" data-tooltip="눌러서 자세히 보기">${lines.join("<br>")}</button>`;
  content.classList.add("cc-has-roll");
  if (card) card.classList.add("cc-hidden-card");
  if (fs) { fs.el.classList.add("cc-hidden-card"); root.classList.add("cc-has-roll"); }
  content.prepend(wrap);
  wrap.querySelector(".cc-roll__line").addEventListener("click", ev => {
    ev.preventDefault();
    ev.stopPropagation();
    const open = content.classList.toggle("cc-roll-open");
    root?.classList.toggle("cc-roll-open", open);
    ev.currentTarget.setAttribute("aria-expanded", String(open));
  });
}

/* ───────── 메시지 하나 꾸미기 ───────── */

export function decorateMessage(message, html) {
  if (!on() || !html || html.classList.contains("cc-msg")) return;
  html.classList.add("cc-msg");
  html.dataset.ccTab = tabOf(message);
  if (isDM(message)) html.classList.add("cc-msg--dm");

  const bg = flagOf(message, "bg");
  if (typeof bg === "string" && HEX.test(bg)) {
    html.classList.add("cc-msg--bg");
    html.style.setProperty("--cc-msg-bg", bg);
  }

  const header = html.querySelector(".message-header");
  const content = html.querySelector(".message-content");

  // 본문 칸으로 감싸기
  const body = document.createElement("div");
  body.className = "cc-msg__body";
  body.append(...html.childNodes);
  html.append(body);

  if (isSystem(message)) {
    html.classList.add("cc-msg--system");
  } else {
    const src = findPortrait(message, portraitOpts());
    const name = message.alias ?? message.speaker?.alias ?? message.author?.name;
    const av = document.createElement("div");
    av.className = "cc-msg__avatar";
    av.innerHTML = src ? imgAvatar(src) : letterAvatar(name, userColor(message.author));
    html.prepend(av);
  }

  if (header) {
    const sender = header.querySelector(".message-sender");
    const time = document.createElement("time");
    time.className = "cc-msg__time";
    time.dateTime = new Date(message.timestamp ?? Date.now()).toISOString();
    time.textContent = clock(message.timestamp);
    time.dataset.tooltip = fullTime(message.timestamp);
    const chip = scopeChip(message);
    const frag = document.createDocumentFragment();
    if (chip) {
      const c = document.createElement("span");
      c.className = "cc-chip";
      c.innerHTML = `<i class="fa-solid ${chip.icon}" aria-hidden="true"></i>${esc(chip.label)}`;
      frag.append(c);
    }
    frag.append(time);
    if (sender) sender.after(frag); else header.prepend(frag);

    // 마우스를 올릴 때만 보이는 단추
    const acts = document.createElement("div");
    acts.className = "cc-msg__actions";
    acts.innerHTML = `<button type="button" data-cc-act="copy" aria-label="복사" data-tooltip="복사"><i class="fa-solid fa-copy"></i></button>`
      + (message.canUserModify?.(game.user, "delete") || game.user.isGM ? `<button type="button" data-cc-act="delete" aria-label="삭제" data-tooltip="삭제"><i class="fa-solid fa-trash"></i></button>` : "");
    acts.addEventListener("click", async ev => {
      const b = ev.target.closest("[data-cc-act]");
      if (!b) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (b.dataset.ccAct === "copy") {
        const text = (content?.innerText ?? "").trim();
        try { await navigator.clipboard.writeText(text); ui.notifications?.info("복사했어요."); }
        catch { ui.notifications?.warn("복사하지 못했어요."); }
      } else if (b.dataset.ccAct === "delete") {
        await message.delete();
      }
    });
    html.append(acts);
  }

  if (content) {
    rollLine(message, content, html);
    // 큰 그림은 높이를 줄이고 눌러서 크게 보기 (채팅 이미지 기능이 이미 다루는 그림은 그대로)
    content.querySelectorAll("img:not(.crafter-chat-img):not(.cc-avatar)").forEach(img => {
      if (img.closest(".dice-roll, .cc-roll")) return;
      img.classList.add("cc-zoomable");
      img.addEventListener("click", ev => {
        ev.preventDefault();
        const IP = foundry.applications?.apps?.ImagePopout;
        if (IP) new IP({ src: img.src, window: { title: "이미지" } }).render({ force: true });
        else window.open(img.src, "_blank");
      });
    });
  }
}

/** 기능을 켜고 끌 때 이미 그려진 메시지 다시 그리기 */
export function rerenderLog() {
  try { ui.chat?.render?.({ force: true }); } catch (err) { console.warn("crafter-core | 채팅 다시 그리기", err); }
}

/* ───────── 접힌 사이드바: 새 메시지가 아래에서 올라오며 위 메시지를 밀어 올린다 ───────── */
let riseObserver = null;
export function watchRise() {
  if (riseObserver) return;
  // 코어가 알림 칸을 다시 그려도 놓치지 않도록 화면 전체(#interface)에서 #chat-notifications 안의 새 메시지만 본다
  const host = document.getElementById("interface") ?? document.body;
  riseObserver = new MutationObserver(records => {
    if (!on()) return;
    for (const r of records) for (const n of r.addedNodes) {
      if (n.nodeType !== 1) continue;
      const msg = n.classList.contains("chat-message") ? n : null;
      if (!msg || !msg.closest("#chat-notifications")) continue;
      rise(msg);
    }
  });
  riseObserver.observe(host, { childList: true, subtree: true });
}

/** 코어가 붙인 등장 움직임(위에서 내려옴)을 지운다. 우리 cc- 움직임과 나중의 사라짐은 건드리지 않는다 */
function cancelCore(el) {
  for (const a of el.getAnimations?.() ?? []) {
    if (String(a.animationName ?? "").startsWith("cc-")) continue;
    try { a.cancel(); } catch { /* */ }
  }
  el.style.removeProperty("transform");
  el.style.removeProperty("height");
  el.style.removeProperty("max-height");
}

function rise(el, tries = 0) {
  if (matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  cancelCore(el);
  const log = el.parentElement;
  if (!log) return;
  // 첫 메시지 때는 목록 칸(.chat-log, .overflow)이 숨김에서 막 풀리며 통째로 움직인다 — 그 움직임도 지운다
  for (const box of [log, log.parentElement]) if (box && box.id !== "chat-notifications") cancelCore(box);
  // 아직 숨김(높이 0)이면 보이게 된 다음 프레임에 다시
  if (!el.getBoundingClientRect().height && tries < 4) return void requestAnimationFrame(() => rise(el, tries + 1));
  const gap = parseFloat(getComputedStyle(log).rowGap) || 4;
  const dy = `${Math.round(el.getBoundingClientRect().height + gap) || 48}px`;
  const play = (node, cls) => {
    node.classList.remove("cc-rise-in", "cc-push-up");
    node.style.setProperty("--cc-rise", dy);
    void node.offsetWidth;   // 같은 움직임을 다시 시작하도록
    node.classList.add(cls);
    const done = () => { node.classList.remove(cls); node.style.removeProperty("--cc-rise"); };
    node.addEventListener("animationend", done, { once: true });
    setTimeout(done, 600);
  };
  for (const p of log.children) if (p !== el && p.classList.contains("chat-message") && p.offsetParent
    && p.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) play(p, "cc-push-up");
  play(el, "cc-rise-in");
  // 코어가 한 박자 늦게 움직임을 거는 경우까지 지운다
  const again = () => { cancelCore(el); for (const box of [log, log.parentElement]) if (box && box.id !== "chat-notifications") cancelCore(box); };
  requestAnimationFrame(again);
  setTimeout(again, 60);
  setTimeout(again, 180);
  setTimeout(again, 320);
}
