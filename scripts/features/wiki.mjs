import { isEnabled, getFeatureState } from "./registry.mjs";
import { registerStore, getItems, getItem, upsertItem, removeItem, storeHook, newId } from "../net/world-store.mjs";
import { esc, whenReady } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { registerRecordEntry, refreshRecordsButton } from "./records.mjs";

/**
 * 위키: 세계관 용어·인물·장소를 적어 두는 사전.
 * 채팅(과 단서 보드)에 등재된 이름이 나오면 링크가 되고, 마우스를 올리면 요약이 뜬다.
 */
const FEATURE = "wiki";
const KEY = "wiki";

const canSee = e => !e.secret || game.user.isGM;
export const visibleEntries = () => getItems(KEY).filter(canSee);
const canEdit = () => game.user.isGM || getFeatureState(FEATURE).options.playersEdit;

/* ───────── 자동 링크 ───────── */

let matcher = null;   // { re, map: term → id }
function buildMatcher() {
  const map = new Map();
  for (const e of visibleEntries()) {
    for (const term of [e.title, ...(e.aliases ?? [])]) {
      const t = term?.trim();
      if (t && t.length >= 2 && !map.has(t)) map.set(t, e.id);
    }
  }
  if (!map.size) return (matcher = null);
  const terms = [...map.keys()].sort((a, b) => b.length - a.length).map(t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  matcher = { re: new RegExp(terms.join("|"), "g"), map };
}

/** 요소 안의 글자에서 위키 용어를 찾아 링크로 바꾼다 (이미 링크/코드 안은 제외) */
export function linkify(root) {
  if (!root || !isEnabled(FEATURE) || !getFeatureState(FEATURE).options.chatLinks) return;
  if (matcher === null) buildMatcher();
  if (!matcher) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: n => n.parentElement?.closest("a, code, pre, script, style, .crafter-wiki-link, input, textarea")
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue;
    matcher.re.lastIndex = 0;
    if (!matcher.re.test(text)) continue;
    matcher.re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = matcher.re.exec(text))) {
      if (m.index > last) frag.append(text.slice(last, m.index));
      const a = document.createElement("a");
      a.className = "crafter-wiki-link";
      a.dataset.wikiId = matcher.map.get(m[0]);
      a.textContent = m[0];
      frag.append(a);
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.append(text.slice(last));
    node.replaceWith(frag);
  }
}

function relinkChat() {
  // 최근 메시지만 다시 연결한다 (긴 세션에서 채팅 전체를 매번 훑지 않게)
  [...document.querySelectorAll(".chat-message .message-content")].slice(-120).forEach(linkify);
}

/* ───────── 요약 툴팁 ───────── */

let tip = null;
function showTip(a) {
  const e = getItem(KEY, a.dataset.wikiId);
  if (!e || !canSee(e)) return;
  tip ??= Object.assign(document.createElement("div"), { className: "crafter-wiki-tip", role: "tooltip" });
  const summary = e.summary || (e.body ?? "").slice(0, 140) + ((e.body ?? "").length > 140 ? "…" : "");
  tip.innerHTML = `<strong>${esc(e.title)}</strong>${e.category ? `<small>${esc(e.category)}</small>` : ""}<p>${esc(summary) || "<em>요약 없음</em>"}</p><span>클릭하면 위키로 이동</span>`;
  document.body.append(tip);
  const r = a.getBoundingClientRect();
  const tr = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - tr.width - 8, Math.max(8, r.left))}px`;
  tip.style.top = `${r.top - tr.height - 8 < 8 ? r.bottom + 8 : r.top - tr.height - 8}px`;
}
function hideTip() { tip?.remove(); }

/* ───────── 위키 창 ───────── */

let current = null;   // 지금 보고 있는 항목 id
let editing = false;
let query = "";
let win = null;

export function openWiki(id = null) {
  if (!isEnabled(FEATURE)) return;
  current = id ?? current;
  editing = false;
  if (!win?.el.isConnected) {
    win = floatingWindow({ id: "crafter-wiki", title: "위키", icon: "fa-solid fa-book-atlas", className: "crafter-wiki", w: 760, h: 560,
      onClose: () => { win = null; } });
  }
  render();
}

function render() {
  if (!win?.el.isConnected) return;
  const all = visibleEntries().sort((a, b) => a.title.localeCompare(b.title, "ko"));
  const q = query.trim().toLowerCase();
  const list = all.filter(e => !q || [e.title, e.summary, e.category, ...(e.aliases ?? [])].join(" ").toLowerCase().includes(q));
  const groups = new Map();
  for (const e of list) {
    const c = e.category || "분류 없음";
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c).push(e);
  }
  if (current && !getItem(KEY, current)) current = null;
  const entry = current ? getItem(KEY, current) : null;

  win.body.innerHTML = `<div class="crafter-wiki__layout">
    <aside class="crafter-wiki__side">
      <input type="search" aria-label="위키 검색" placeholder="위키 검색" value="${esc(query)}" data-search>
      ${canEdit() ? `<button type="button" class="crafter-btn-primary crafter-wiki__new" data-new><i class="fa-solid fa-plus"></i> 새 항목</button>` : ""}
      <nav class="crafter-wiki__list">${[...groups].map(([c, items]) => `<div class="crafter-wiki__group"><h4>${esc(c)}</h4>
        ${items.map(e => `<button type="button" data-open="${e.id}" class="${e.id === current ? "is-active" : ""}">${esc(e.title)}${e.secret ? ' <i class="fa-solid fa-eye-slash" title="GM 전용"></i>' : ""}</button>`).join("")}</div>`).join("")
        || `<p class="crafter-wiki__empty">${all.length ? "검색 결과가 없어요." : "아직 항목이 없어요."}</p>`}</nav>
    </aside>
    <article class="crafter-wiki__main">${editing ? editHTML(entry) : viewHTML(entry)}</article>
  </div>`;

  const b = win.body;
  b.querySelector("[data-search]").addEventListener("input", ev => {
    query = ev.target.value;
    const pos = ev.target.selectionStart;
    render();
    const s = win.body.querySelector("[data-search]"); s.focus(); s.setSelectionRange(pos, pos);
  });
  b.querySelector("[data-new]")?.addEventListener("click", () => { current = null; editing = true; render(); });
  b.querySelectorAll("[data-open]").forEach(x => x.addEventListener("click", () => { current = x.dataset.open; editing = false; render(); }));
  b.querySelector("[data-edit]")?.addEventListener("click", () => { editing = true; render(); });
  b.querySelector("[data-delete]")?.addEventListener("click", async () => {
    if (!entry || !window.confirm(`「${entry.title}」 항목을 지울까요?`)) return;
    await removeItem(KEY, entry.id);
    current = null;
  });
  b.querySelector("[data-cancel]")?.addEventListener("click", () => { editing = false; render(); });
  b.querySelector("form.crafter-wiki__form")?.addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = ev.target.elements;
    const title = f.title.value.trim();
    if (!title) return ui.notifications.warn("제목을 적어 주세요.");
    const item = {
      id: entry?.id ?? newId(), title,
      category: f.category.value.trim(),
      aliases: f.aliases.value.split(",").map(s => s.trim()).filter(Boolean),
      summary: f.summary.value.trim(),
      body: f.body.value,
      secret: !!f.secret?.checked
    };
    const prev = [current, editing];
    current = item.id; editing = false;
    if (await upsertItem(KEY, item)) render();
    else { [current, editing] = prev; }
  });
  linkify(b.querySelector(".crafter-wiki__body"));
}

function viewHTML(e) {
  if (!e) return `<div class="crafter-wiki__placeholder"><i class="fa-solid fa-book-atlas"></i><p>왼쪽에서 항목을 고르거나 새 항목을 만들어 보세요.</p>
    <p class="crafter-option__hint">위키에 등록된 이름이나 별칭이 채팅에 나오면 자동으로 링크가 걸리고, 마우스를 올리면 요약이 보여요.</p></div>`;
  const paras = (e.body ?? "").split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  return `<header class="crafter-wiki__head">
      <div><h2>${esc(e.title)}</h2>
        <div class="crafter-wiki__meta">${e.category ? `<span class="crafter-badge">${esc(e.category)}</span>` : ""}
          ${(e.aliases ?? []).map(a => `<span class="crafter-badge">${esc(a)}</span>`).join("")}
          ${e.secret ? `<span class="crafter-badge world"><i class="fa-solid fa-eye-slash"></i> GM 전용</span>` : ""}</div></div>
      ${canEdit() ? `<div class="crafter-wiki__tools"><button type="button" data-edit><i class="fa-solid fa-pen"></i> 편집</button>
        <button type="button" data-delete class="is-danger" aria-label="항목 삭제" data-tooltip="항목 삭제"><i class="fa-solid fa-trash"></i></button></div>` : ""}
    </header>
    ${e.summary ? `<p class="crafter-wiki__summary">${esc(e.summary)}</p>` : ""}
    <div class="crafter-wiki__body">${paras || "<p><em>본문이 비어 있어요.</em></p>"}</div>`;
}

function editHTML(e) {
  return `<form class="crafter-wiki__form">
    <label class="crafter-field"><span>제목</span><input type="text" name="title" value="${esc(e?.title ?? "")}" maxlength="60" required></label>
    <div class="crafter-wiki__row">
      <label class="crafter-field"><span>분류</span><input type="text" name="category" value="${esc(e?.category ?? "")}" placeholder="예: 인물, 장소, 조직" maxlength="30"></label>
      <label class="crafter-field"><span>별칭 (쉼표로 구분)</span><input type="text" name="aliases" value="${esc((e?.aliases ?? []).join(", "))}" placeholder="예: 박사, 아미티지"></label>
    </div>
    <label class="crafter-field"><span>요약 (마우스를 올리면 보이는 한두 줄)</span><input type="text" name="summary" value="${esc(e?.summary ?? "")}" maxlength="160"></label>
    <label class="crafter-field crafter-wiki__bodyfield"><span>본문 (빈 줄로 문단 구분)</span><textarea name="body" rows="10">${esc(e?.body ?? "")}</textarea></label>
    ${game.user.isGM ? `<label class="crafter-check"><input type="checkbox" name="secret" ${e?.secret ? "checked" : ""}> GM 전용 (플레이어에게 안 보이고 링크도 안 걸려요)</label>` : ""}
    <footer class="crafter-wiki__actions"><button type="button" data-cancel>취소</button><button type="submit" class="crafter-btn-primary">저장</button></footer>
  </form>`;
}

/* ───────── 기능 정의 ───────── */

export const wikiFeature = {
  setup() {
    registerStore(KEY, {
      canWrite: (user, op, item, prev) => user.isGM || (getFeatureState(FEATURE).options.playersEdit && !prev?.secret && !item?.secret)
    });
    Hooks.on(storeHook(KEY), () => { matcher = null; relinkChat(); if (win) render(); });
    Hooks.on("renderChatMessageHTML", (msg, html) => linkify(html.querySelector(".message-content")));
    document.addEventListener("mouseover", ev => { const a = ev.target.closest?.(".crafter-wiki-link"); if (a) showTip(a); }, true);
    document.addEventListener("mouseout", ev => { if (ev.target.closest?.(".crafter-wiki-link")) hideTip(); }, true);
    document.addEventListener("click", ev => {
      const a = ev.target.closest?.(".crafter-wiki-link");
      if (!a) return;
      ev.preventDefault();
      hideTip();
      openWiki(a.dataset.wikiId);
    }, true);
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-book-atlas", title: "위키", sub: "인물·장소·용어 사전", open: () => openWiki() });
  },
  enable() { whenReady(() => { matcher = null; refreshRecordsButton(); relinkChat(); }); },
  update() { matcher = null; },
  disable() { whenReady(() => { win?.close(); refreshRecordsButton(); }); }
};
