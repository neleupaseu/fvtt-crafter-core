import { addDismiss } from "../ui/dismiss.mjs";
import { bringToFront } from "../ui/window.mjs";
import { MODULE_ID } from "../constants.mjs";
import { isEnabled } from "./registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { esc, toast } from "../ui/overlay.mjs";

const FEATURE = "handout-share";
const TAGS_SETTING = "playerTags";
const ACTION = "crafterQuickShare";

/* ═══════════════ 기능 진입점 ═══════════════ */

export { showHandout };
export const handoutFeature = {
  setup() {
    game.settings.register(MODULE_ID, TAGS_SETTING, { scope: "world", config: false, type: Object, default: {} });
    onSocket("handout", payload => {
      if (isEnabled(FEATURE) || (payload.fromChatImage && isEnabled("chat-images"))) showHandout(payload);
    });

    // 저널·저널 페이지·이미지 창 머리에 "빠른 공개" 버튼 (GM)
    Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
      if (!game.user.isGM || !isEnabled(FEATURE) || !shareSourceFromApp(app)) return;
      if (controls.some(c => c.action === ACTION)) return;
      app.options.actions[ACTION] ??= function () { openShareDialog(shareSourceFromApp(this)); };
      controls.unshift({ action: ACTION, icon: "fa-solid fa-share-from-square", label: "빠른 공개" });
    });

    // 저널 목록 우클릭 메뉴
    Hooks.on("getJournalEntryContextOptions", (app, items) => {
      if (!game.user.isGM) return;
      const find = li => game.journal.get(li?.dataset?.entryId ?? li?.closest?.("[data-entry-id]")?.dataset.entryId);
      items.push({
        label: "빠른 공개", name: "빠른 공개", icon: "fa-solid fa-share-from-square",
        visible: () => isEnabled(FEATURE), condition: () => isEnabled(FEATURE),
        onClick: (event, li) => openShareDialog({ doc: find(li) }),
        callback: li => openShareDialog({ doc: find(li?.[0] ?? li) })
      });
    });
  },
  enable() {},
  disable() { document.querySelectorAll(".crafter-handout").forEach(el => el.remove()); }
};

/** 창에서 공개할 대상(문서 또는 이미지)을 찾는다 */
function shareSourceFromApp(app) {
  const doc = app.document;
  if (doc?.documentName === "JournalEntry" || doc?.documentName === "JournalEntryPage") return { doc };
  const ImagePopout = foundry.applications?.apps?.ImagePopout;
  if ((ImagePopout && app instanceof ImagePopout) || app.constructor?.name === "ImagePopout") {
    const src = app.options?.src ?? app.src;
    if (src) return { image: { src, title: app.options?.window?.title ?? app.title ?? "이미지", caption: app.options?.caption ?? "" } };
  }
  return null;
}

/* ═══════════════ 내용 만들기 (GM 쪽에서 미리 그려서 보냄 → 플레이어 권한 변경 불필요) ═══════════════ */

async function enrich(html, relativeTo) {
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  try { return await TE.enrichHTML(html ?? "", { secrets: false, relativeTo }); }
  catch { return html ?? ""; }
}

async function pageBlocks(page) {
  const title = page.name;
  if (page.type === "image" && page.src) return [{ kind: "image", src: page.src, caption: page.image?.caption ?? "", title }];
  if (page.type === "video" && page.src) return [{ kind: "video", src: page.src, title }];
  if (page.type === "text") return [{ kind: "text", html: await enrich(page.text?.content, page), title }];
  return [];
}

async function buildPayload(source) {
  if (source.image) {
    return { title: source.image.title, blocks: [{ kind: "image", src: source.image.src, caption: source.image.caption }] };
  }
  const doc = source.doc;
  if (!doc) return null;
  if (doc.documentName === "JournalEntryPage") return { title: doc.name, blocks: await pageBlocks(doc) };
  const pages = doc.pages.contents.sort((a, b) => a.sort - b.sort);
  const blocks = [];
  for (const p of pages) blocks.push(...await pageBlocks(p));
  return { title: doc.name, blocks, multi: pages.length > 1 };
}

/* ═══════════════ 공개 대상 선택 창 ═══════════════ */

function playerTags() { return game.settings.get(MODULE_ID, TAGS_SETTING) ?? {}; }

export async function openShareDialog(source) {
  if (!game.user.isGM || !source) return;
  const payload = await buildPayload(source);
  if (!payload?.blocks?.length) return ui.notifications.warn("공개할 내용이 없어요.");

  const players = game.users.filter(u => u.active && !u.isGM);
  const tags = playerTags();
  const allTags = [...new Set(game.users.filter(u => !u.isGM).flatMap(u => tags[u.id] ?? []))].sort();

  document.getElementById("crafter-share")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "crafter-share";
  wrap.className = "crafter-center is-dim is-modal";
  wrap.innerHTML = `<form class="crafter-center__panel crafter-form crafter-share tone-info" role="dialog" aria-modal="true">
    <header><i class="fa-solid fa-share-from-square"></i><h2>빠른 공개</h2></header>
    <p class="crafter-form__intro">「${esc(payload.title)}」을(를) 누구에게 보여 줄까요?</p>

    <div class="crafter-share__group">
      <div class="crafter-share__label">대상</div>
      <div class="crafter-chips">
        <button type="button" class="crafter-chip is-all is-on" data-all aria-pressed="true"><i class="fa-solid fa-users"></i> 전체</button>
        ${players.map(u => `<button type="button" class="crafter-chip" data-user="${u.id}" aria-pressed="false" style="--chip:${esc(u.color?.css ?? u.color ?? "#888")}">
          <span class="crafter-chip__dot"></span>${esc(u.name)}${u.character ? `<small>${esc(u.character.name)}</small>` : ""}</button>`).join("")
        || `<span class="crafter-share__empty">접속한 플레이어가 없어요.</span>`}
      </div>
    </div>

    <div class="crafter-share__group">
      <div class="crafter-share__label">태그 <button type="button" class="crafter-link" data-edit-tags>태그 관리</button></div>
      <div class="crafter-chips">
        ${allTags.map(t => `<button type="button" class="crafter-chip is-tag" data-tag="${esc(t)}" aria-pressed="false"><i class="fa-solid fa-tag"></i> ${esc(t)}</button>`).join("")
        || `<span class="crafter-share__empty">아직 태그가 없어요. '태그 관리'에서 플레이어에게 태그를 붙여 보세요.</span>`}
      </div>
    </div>

    <fieldset class="crafter-radio">
      <legend>닫힘 방식</legend>
      <label><input type="radio" name="close" value="manual" checked> 직접 닫을 때까지 유지</label>
      <label><input type="radio" name="close" value="auto"> <span>자동으로 닫기 <input type="number" name="seconds" value="15" min="3" max="600" class="crafter-inline-num"> 초 뒤</span></label>
    </fieldset>

    <p class="crafter-share__summary" data-summary></p>
    <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary"><i class="fa-solid fa-paper-plane"></i> 공개</button></footer>
  </form>`;
  document.body.append(wrap);

  const form = wrap.querySelector("form");
  const allBtn = form.querySelector("[data-all]");
  const userBtns = [...form.querySelectorAll("[data-user]")];
  const tagBtns = [...form.querySelectorAll("[data-tag]")];
  const setOn = (btn, on) => { btn.classList.toggle("is-on", on); btn.setAttribute("aria-pressed", String(on)); };

  const recipients = () => {
    if (allBtn.classList.contains("is-on")) return null;   // 전체
    const ids = new Set(userBtns.filter(b => b.classList.contains("is-on")).map(b => b.dataset.user));
    const chosenTags = tagBtns.filter(b => b.classList.contains("is-on")).map(b => b.dataset.tag);
    for (const u of game.users) if (!u.isGM && (tags[u.id] ?? []).some(t => chosenTags.includes(t))) ids.add(u.id);
    return [...ids];
  };
  const refresh = () => {
    const r = recipients();
    const out = form.querySelector("[data-summary]");
    if (r === null) out.textContent = `접속한 플레이어 ${players.length}명 전체에게 보여요.`;
    else if (!r.length) out.textContent = "대상을 골라 주세요.";
    else out.textContent = `${r.map(id => game.users.get(id)?.name).filter(Boolean).join(", ")}에게 보여요.`;
    form.querySelector("button[type=submit]").disabled = Array.isArray(r) && !r.length;
  };
  const anyPicked = () => [...userBtns, ...tagBtns].some(b => b.classList.contains("is-on"));

  allBtn.addEventListener("click", () => {
    setOn(allBtn, true);
    [...userBtns, ...tagBtns].forEach(b => setOn(b, false));
    refresh();
  });
  for (const b of [...userBtns, ...tagBtns]) b.addEventListener("click", () => {
    setOn(b, !b.classList.contains("is-on"));
    setOn(allBtn, !anyPicked());       // 한 명이라도 고르면 '전체'는 자동으로 꺼짐, 모두 해제하면 다시 켜짐
    refresh();
  });
  form.querySelector("[name=seconds]").addEventListener("focus", () => { form.querySelector("input[value=auto]").checked = true; });

  const close = () => { wrap.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = ev => { if (ev.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  form.querySelector("[data-cancel]").addEventListener("click", close);
  form.querySelector("[data-edit-tags]").addEventListener("click", async () => {
    close();
    if (await openTagEditor()) openShareDialog(source);
  });

  form.addEventListener("submit", ev => {
    ev.preventDefault();
    const r = recipients();
    const auto = form.querySelector("input[value=auto]").checked;
    const seconds = auto ? Math.max(3, Number(form.elements.seconds.value) || 15) : 0;
    emitSocket("handout", { ...payload, autoClose: seconds, from: game.user.name },
      { recipients: r ?? undefined, local: false });
    const who = r === null ? "모두" : `${r.length}명`;
    toast({ icon: "fa-solid fa-share-from-square", title: `「${payload.title}」을(를) ${who}에게 공개했어요`,
      body: seconds ? `${seconds}초 뒤 자동으로 닫혀요.` : "플레이어가 직접 닫을 때까지 보여요.", duration: 4000 });
    close();
  });
  refresh();
}

/* ═══════════════ 플레이어 태그 관리 ═══════════════ */

export function openTagEditor() {
  return new Promise(resolve => {
    const tags = playerTags();
    const players = game.users.filter(u => !u.isGM);
    document.getElementById("crafter-tags")?.remove();
    const wrap = document.createElement("div");
    wrap.id = "crafter-tags";
    wrap.className = "crafter-center is-dim is-modal";
    wrap.innerHTML = `<form class="crafter-center__panel crafter-form tone-info" role="dialog" aria-modal="true">
      <header><i class="fa-solid fa-tags"></i><h2>플레이어 태그</h2></header>
      <p class="crafter-form__intro">쉼표로 여러 개를 적을 수 있어요. 예: 탐사자팀, 1층</p>
      ${players.map(u => `<label class="crafter-field crafter-tagrow"><span>${esc(u.name)}${u.active ? "" : " (오프라인)"}</span>
        <input type="text" name="${u.id}" value="${esc((tags[u.id] ?? []).join(", "))}" placeholder="태그 없음"></label>`).join("")}
      <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary">저장</button></footer>
    </form>`;
    document.body.append(wrap);
    const form = wrap.querySelector("form");
    const done = v => { wrap.remove(); resolve(v); };
    form.querySelector("[data-cancel]").addEventListener("click", () => done(false));
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      const next = {};
      for (const u of players) {
        const list = form.elements[u.id].value.split(",").map(s => s.trim()).filter(Boolean);
        if (list.length) next[u.id] = [...new Set(list)];
      }
      await game.settings.set(MODULE_ID, TAGS_SETTING, next);
      done(true);
    });
  });
}

/* ═══════════════ 받는 쪽: 핸드아웃 창 ═══════════════ */

let stackIndex = 0;

function showHandout({ title, blocks, autoClose, from }) {
  const el = document.createElement("section");
  el.className = "crafter-handout";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", title);
  const offset = (stackIndex++ % 5) * 24;
  el.style.setProperty("--offset", `${offset}px`);
  el.innerHTML = `<header class="crafter-handout__head">
      <i class="fa-solid fa-scroll"></i><h3>${esc(title)}</h3>
      <button type="button" class="crafter-handout__close" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>
    </header>
    <div class="crafter-handout__body">${blocks.map(b => {
      if (b.kind === "image") return `<figure><img src="${esc(b.src)}" alt="${esc(b.caption || title)}"${/^\d{1,3}vh$/.test(b.maxH ?? "") ? ` style="max-height:${b.maxH};width:auto;margin:0 auto"` : ""}>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ""}</figure>`;
      if (b.kind === "video") return `<video src="${esc(b.src)}" controls playsinline></video>`;
      return `<div class="crafter-handout__text">${b.html}</div>`;   // GM이 만든 저널 내용
    }).join("")}</div>
    ${autoClose ? `<div class="crafter-handout__timer" style="--dur:${autoClose}s"></div>` : ""}`;
  document.body.append(el);

  const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 200); };
  el.querySelector(".crafter-handout__close").addEventListener("click", close);
  addDismiss({ el, close });
  if (autoClose) setTimeout(close, autoClose * 1000);
  makeDraggable(el, el.querySelector(".crafter-handout__head"));
  bringToFront(el);
  el.addEventListener("pointerdown", () => bringToFront(el));
}

function makeDraggable(el, handle) {
  handle.addEventListener("pointerdown", ev => {
    if (ev.target.closest("button")) return;
    const rect = el.getBoundingClientRect();
    const dx = ev.clientX - rect.left, dy = ev.clientY - rect.top;
    el.style.left = `${rect.left}px`; el.style.top = `${rect.top}px`; el.style.transform = "none";
    const move = e => { el.style.left = `${e.clientX - dx}px`; el.style.top = `${Math.max(0, e.clientY - dy)}px`; };
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  });
}
