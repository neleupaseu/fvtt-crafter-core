import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { esc, whenReady, formModal, toast } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { registerRecordEntry, refreshRecordsButton } from "./records.mjs";
import { registerStringSettings, loadLinks, attachPin, removeLinksFor, clearStrings, PIN_COLORS } from "./note-strings.mjs";
import { newId, registerStore, getItems, upsertItem, removeItem, storeHook } from "../net/world-store.mjs";

/**
 * 메모장: 메모를 여러 장 띄워 두고 화면 어디든 옮긴다.
 * 스타일은 메모마다 고른다: 메모장(심플) / 포스트잇 / 창(Foundry 기본 창과 비슷).
 *
 * 저장
 *  - 내 메모의 원본은 이 브라우저(클라이언트 설정 "notes")에 있다. GM이 없어도 바로 쓰고 고칠 수 있다.
 *  - GM이 접속해 있으면 내 메모를 월드 저장소 "notes"에 옮겨 둔다(위치·열림 상태 제외).
 *    GM은 모든 메모를 볼 수 있고, 공개 범위에 든 사람은 읽기 전용으로 볼 수 있다.
 *  - 남의 메모를 어디에 띄웠는지는 내 브라우저("noteViews")에만 기억한다.
 * 공개 범위: private(나·GM) / all(모두) / users(고른 사람들)
 */
const FEATURE = "notes";
const SETTING = "notes";
const VIEWS = "noteViews";
const STORE = "notes";
export const NOTE_STYLES = { simple: "메모장", postit: "포스트잇", window: "창" };
export const SHARE_LABEL = { private: "나만 (GM은 볼 수 있음)", all: "모두에게 공개", users: "고른 사람에게만" };
const POSTIT_COLORS = ["#FFF3A3", "#FFD6E0", "#CDEFC8", "#CFE6FF", "#E4D7FF", "#FFE0B8"];
const LAYOUT_KEYS = ["x", "y", "w", "h", "open"];

let notes = [];          // 내 메모 (원본)
let views = {};          // 남의 메모 화면 배치 { id: {x,y,w,h,open} }
let saveTimer = null, viewTimer = null, mirrorTimer = null;
let known = null;        // 공개 알림용: 이미 볼 수 있던 남의 메모 id

const me = () => game.user.id;
const find = id => notes.find(n => n.id === id);
const shared = () => getItems(STORE);
const sharedNote = id => shared().find(n => n.id === id);
const isMine = n => !n.owner || n.owner === me();

export function canSee(n, user = game.user) {
  if (!n) return false;
  if (user.isGM || n.owner === user.id) return true;
  if (n.share === "all") return true;
  return n.share === "users" && (n.users ?? []).includes(user.id);
}

/** 남의 메모 중 내가 볼 수 있는 것 */
const othersVisible = () => shared().filter(n => n.owner !== me() && canSee(n));

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => game.settings.set(MODULE_ID, SETTING, notes), 400);
  scheduleMirror();
}
function saveViews() {
  clearTimeout(viewTimer);
  viewTimer = setTimeout(() => game.settings.set(MODULE_ID, VIEWS, views), 400);
}

/* ───────── 월드 저장소로 옮기기 (GM이 있을 때) ───────── */

const hasGM = () => game.users.some(u => u.isGM && u.active);
const publicCopy = n => {
  const out = { ...n, owner: me(), share: n.share ?? "private", users: n.users ?? [] };
  for (const k of LAYOUT_KEYS) delete out[k];
  return out;
};

function scheduleMirror(delay = 1200) {
  clearTimeout(mirrorTimer);
  mirrorTimer = setTimeout(mirror, delay);
}

/** 내 메모를 저장소와 맞춘다: 바뀐 것은 올리고, 지운 것은 내린다 */
async function mirror() {
  if (!isEnabled(FEATURE) || !hasGM()) return;
  const remote = new Map(shared().filter(n => n.owner === me()).map(n => [n.id, n]));
  for (const n of notes) {
    const copy = publicCopy(n);
    const r = remote.get(n.id);
    remote.delete(n.id);
    const same = r && ["title", "text", "style", "color", "pinColor", "share"].every(k => r[k] === copy[k])
      && JSON.stringify(r.users ?? []) === JSON.stringify(copy.users);
    if (!same) await upsertItem(STORE, copy);
  }
  for (const id of remote.keys()) await removeItem(STORE, id);
}

/* ───────── 만들기·띄우기 ───────── */

export function createNote(style) {
  const n = {
    id: newId(), owner: me(), title: "메모", text: "", share: "private", users: [],
    style: style ?? getFeatureState(FEATURE).options.defaultStyle ?? "postit",
    color: POSTIT_COLORS[notes.length % POSTIT_COLORS.length], pinColor: PIN_COLORS[0],
    x: 120 + (notes.length % 6) * 28, y: 100 + (notes.length % 6) * 28, w: 260, h: 240, open: true
  };
  notes.push(n);
  save();
  mountNote(n);
  refreshList();
}

const ownerName = n => game.users.get(n.owner)?.name ?? "알 수 없음";
function shareBadge(n) {
  if (n.share === "all") return `<i class="fa-solid fa-earth-asia" title="모두에게 공개"></i>`;
  if (n.share === "users") {
    const names = (n.users ?? []).map(id => game.users.get(id)?.name).filter(Boolean).join(", ");
    return `<i class="fa-solid fa-user-group" title="${esc(names)}에게 공개"></i>`;
  }
  return `<i class="fa-solid fa-lock" title="나만 (GM은 볼 수 있음)"></i>`;
}

function mountNote(n) {
  const mine = isMine(n);
  const layout = mine ? n : (views[n.id] ?? {});
  const head = mine
    ? `<input type="text" class="crafter-note__title" value="${esc(n.title)}" maxlength="40" aria-label="메모 제목">
      <span class="crafter-note__share" data-share-badge>${shareBadge(n)}</span>
      <button type="button" class="crafter-note__btn" data-menu aria-label="메모 설정" title="스타일·색·공개·삭제"><i class="fa-solid fa-ellipsis"></i></button>`
    : `<span class="crafter-note__title is-readonly">${esc(n.title || "메모")}</span>
      <span class="crafter-note__owner">${esc(ownerName(n))}</span>`;
  const w = floatingWindow({
    id: `crafter-note-${n.id}`, title: "", icon: "fa-solid fa-note-sticky",
    className: `crafter-note style-${n.style}${mine ? "" : " is-readonly"}`,
    x: layout.x ?? 160, y: layout.y ?? 120, w: layout.w ?? 260, h: layout.h ?? 240, headerExtra: head,
    onClose: () => setOpen(n.id, false),
    onMove: r => {
      if (mine) { const cur = find(n.id); if (cur) { Object.assign(cur, r); save(); } }
      else { views[n.id] = { ...(views[n.id] ?? {}), ...r, open: true }; saveViews(); }
    }
  });
  w.el.style.setProperty("--note", n.color);
  w.el.querySelector(".crafter-window__head h3").remove();
  attachPin(w.el, n.id, mine ? n.pinColor : views[n.id]?.pin, {
    onColor: c => {
      if (mine) { const cur = find(n.id); if (cur) { cur.pinColor = c; save(); } }
      else { views[n.id] = { ...(views[n.id] ?? {}), pin: c }; saveViews(); }
    }
  });
  w.body.innerHTML = `<textarea class="crafter-note__text" placeholder="${mine ? "여기에 적어 두세요…" : ""}" spellcheck="false" ${mine ? "" : "readonly"}>${esc(n.text)}</textarea>`;
  if (!mine) return w;
  w.body.querySelector("textarea").addEventListener("input", ev => { find(n.id).text = ev.target.value; save(); });
  w.el.querySelector(".crafter-note__title").addEventListener("input", ev => { find(n.id).title = ev.target.value; save(); refreshList(); });
  w.el.querySelector("[data-menu]").addEventListener("click", ev => noteMenu(n.id, ev.currentTarget));
  return w;
}

/** 남의 메모 창 내용을 저장소에 맞춘다 (보던 중이면 글만 바꾼다) */
function syncOthers() {
  const visible = new Map(othersVisible().map(n => [n.id, n]));
  document.querySelectorAll(".crafter-note.is-readonly").forEach(el => {
    const id = el.id.replace("crafter-note-", "");
    const n = visible.get(id);
    if (!n) { el.remove(); return; }
    const ta = el.querySelector(".crafter-note__text");
    if (ta && ta.value !== n.text) ta.value = n.text;
    const t = el.querySelector(".crafter-note__title");
    if (t) t.textContent = n.title || "메모";
    el.classList.remove(...Object.keys(NOTE_STYLES).map(s => `style-${s}`));
    el.classList.add(`style-${n.style}`);
    el.style.setProperty("--note", n.color);
  });
  for (const [id, v] of Object.entries(views)) {
    if (v.open && visible.has(id) && !document.getElementById(`crafter-note-${id}`)) mountNote(visible.get(id));
  }
}

/** 새로 공개된 메모 알림 */
function announceShares() {
  const ids = new Set(othersVisible().filter(n => n.share !== "private" || !game.user.isGM).map(n => n.id));
  if (known) {
    for (const id of ids) {
      if (known.has(id)) continue;
      const n = sharedNote(id);
      if (!n || n.share === "private") continue;
      stickNote(n);
      toast({ icon: "fa-solid fa-note-sticky", tone: "info", title: `${ownerName(n)}님이 메모를 붙였어요`, body: n.title || "메모", duration: 4000 });
    }
  }
  known = ids;
}

/** 공개받은 메모를 화면에 '척' 붙인다 (이미 떠 있으면 한 번 흔든다) */
function stickNote(n) {
  let el = document.getElementById(`crafter-note-${n.id}`);
  if (!el) {
    if (!views[n.id]?.x) {
      const k = Object.keys(views).length % 5;
      views[n.id] = { x: Math.round(window.innerWidth / 2 - 130 + k * 26), y: Math.round(window.innerHeight * 0.18 + k * 22), w: 260, h: 240 };
    }
    views[n.id].open = true;
    saveViews();
    el = mountNote(n)?.el;
  }
  if (!el) return;
  el.classList.remove("is-sticking");
  void el.offsetWidth;
  el.classList.add("is-sticking");
  el.addEventListener("animationend", () => el.classList.remove("is-sticking"), { once: true });
}

/* ───────── 메모 메뉴 ───────── */

function noteMenu(id, anchor) {
  document.querySelector(".crafter-note-menu")?.remove();
  const n = find(id);
  const m = document.createElement("div");
  m.className = "crafter-note-menu";
  m.innerHTML = `<div class="crafter-note-menu__label">스타일</div>
    ${Object.entries(NOTE_STYLES).map(([k, v]) => `<button type="button" data-style="${k}" class="${n.style === k ? "is-on" : ""}">${v}</button>`).join("")}
    <div class="crafter-note-menu__label">포스트잇 색</div>
    <div class="crafter-note-menu__colors">${POSTIT_COLORS.map(c => `<button type="button" data-color="${c}" style="--sw:${c}" class="${n.color === c ? "is-on" : ""}" aria-label="${c}"></button>`).join("")}</div>
    <button type="button" data-share><i class="fa-solid fa-share-nodes"></i> 공개 범위…</button>
    <button type="button" data-delete class="is-danger"><i class="fa-solid fa-trash"></i> 메모 지우기</button>`;
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = `${Math.min(window.innerWidth - 200, r.left)}px`;
  m.style.top = `${r.bottom + 4}px`;
  const close = () => { m.remove(); document.removeEventListener("mousedown", outside, true); };
  const outside = ev => { if (!ev.target.closest(".crafter-note-menu")) close(); };
  setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
  m.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const el = document.getElementById(`crafter-note-${id}`);
    if (b.dataset.style) {
      n.style = b.dataset.style;
      el?.classList.remove(...Object.keys(NOTE_STYLES).map(s => `style-${s}`));
      el?.classList.add(`style-${n.style}`);
    } else if (b.dataset.color) {
      n.color = b.dataset.color;
      el?.style.setProperty("--note", n.color);
    } else if (b.hasAttribute("data-share")) {
      close();
      return editShare(id);
    } else if (b.hasAttribute("data-delete")) {
      close();
      return deleteNote(id);
    }
    save();
    close();
  });
}

/** 공개 범위 고르기: 나만 / 모두 / 고른 사람 */
export async function editShare(id) {
  const n = find(id);
  if (!n) return;
  const players = game.users.filter(u => u.id !== me() && !u.isGM);
  const cur = n.share ?? "private";
  const order = [cur, ...["private", "all", "users"].filter(v => v !== cur)];
  const res = await formModal({
    title: "메모 공개 범위", icon: "fa-solid fa-share-nodes", tone: "info", submitLabel: "저장",
    intro: `'${n.title || "메모"}' 메모를 누가 볼 수 있을지 골라요. GM은 언제나 모든 메모를 볼 수 있어요. 공개받은 사람은 읽기만 할 수 있어요.`,
    fields: [
      { name: "share", type: "radio", label: "공개 범위", choices: order.map(v => ({ value: v, label: SHARE_LABEL[v],
        hint: v === "users" ? "아래에서 사람을 골라요" : "" })) },
      ...players.map(u => ({ name: `u_${u.id}`, type: "checkbox", label: u.name, checked: (n.users ?? []).includes(u.id) }))
    ]
  });
  if (!res) return;
  n.share = res.share;
  n.users = res.share === "users" ? players.filter(u => res[`u_${u.id}`]).map(u => u.id) : [];
  if (n.share === "users" && !n.users.length) n.share = "private";
  save();
  scheduleMirror(50);
  const badge = document.querySelector(`#crafter-note-${id} [data-share-badge]`);
  if (badge) badge.innerHTML = shareBadge(n);
  refreshList();
  if (!hasGM() && n.share !== "private") ui.notifications.info("GM이 접속하면 공개돼요.");
}

/** 영구 삭제 (확인 창을 띄운다) */
export async function deleteNote(id) {
  const mine = find(id);
  const n = mine ?? sharedNote(id);
  if (!n) return;
  if (!mine && !game.user.isGM) return;
  const ok = await formModal({
    title: "메모 지우기", icon: "fa-solid fa-trash", tone: "x", submitLabel: "영구 삭제", fields: [],
    intro: `'${n.title || "메모"}'${mine ? "" : ` (${ownerName(n)}님의 메모)`}를 지울까요? 되돌릴 수 없어요.`
  });
  if (!ok) return;
  document.getElementById(`crafter-note-${id}`)?.remove();
  if (mine) {
    notes = notes.filter(x => x.id !== id);
    save();
    scheduleMirror(50);
  } else {
    await removeItem(STORE, id);
  }
  delete views[id];
  saveViews();
  removeLinksFor(id);
  refreshList();
}

/* ───────── 메모 목록 ───────── */

let listWin = null;
function refreshList() { if (listWin?.el.isConnected) listWin.render(); }

function row(n, mine) {
  const open = mine ? n.open : !!views[n.id]?.open;
  const canDelete = mine || game.user.isGM;
  return `<li data-id="${n.id}"><span class="crafter-noteslist__dot" style="--dot:${n.style === "postit" ? n.color : "var(--o-mu)"}"></span>
    <span class="crafter-noteslist__name">${esc(n.title || "메모")}${mine ? "" : `<small> · ${esc(ownerName(n))}</small>`}</span>
    <span class="crafter-noteslist__share">${shareBadge(n)}</span>
    ${mine ? `<button type="button" class="crafter-icon-btn" data-share="${n.id}" title="공개 범위"><i class="fa-solid fa-share-nodes"></i></button>` : ""}
    <button type="button" class="crafter-icon-btn" data-toggle="${n.id}" title="${open ? "숨기기" : "보이기"}"><i class="fa-solid ${open ? "fa-eye" : "fa-eye-slash"}"></i></button>
    ${canDelete ? `<button type="button" class="crafter-icon-btn is-danger" data-del="${n.id}" title="영구 삭제"><i class="fa-solid fa-trash"></i></button>` : ""}</li>`;
}

function openList() {
  if (listWin?.el.isConnected) return listWin.render();
  const w = floatingWindow({ id: "crafter-notes-list", title: "메모 목록", icon: "fa-solid fa-note-sticky", className: "crafter-noteslist", w: 380, h: 440,
    onClose: () => { listWin = null; } });
  listWin = w;
  w.el.style.height = "auto";
  w.el.style.maxHeight = "80vh";
  w.render = () => {
    const others = othersVisible();
    const sharedToMe = others.filter(n => n.share !== "private" || !game.user.isGM);
    const gmOnly = game.user.isGM ? others.filter(n => n.share === "private") : [];
    w.body.innerHTML = `<div class="crafter-noteslist__new">${Object.entries(NOTE_STYLES).map(([k, v]) =>
      `<button type="button" data-new="${k}"><i class="fa-solid fa-plus"></i> ${v}</button>`).join("")}</div>
      <h4>내 메모</h4>
      <ul>${notes.map(n => row(n, true)).join("") || `<li class="crafter-noteslist__empty">메모가 없어요. 위에서 새로 만들어 보세요.</li>`}</ul>
      ${notes.length ? `<div class="crafter-noteslist__all"><button type="button" class="crafter-link" data-all="1">모두 보이기</button><button type="button" class="crafter-link" data-all="0">모두 숨기기</button></div>` : ""}
      ${sharedToMe.length ? `<h4>공개받은 메모</h4><ul>${sharedToMe.map(n => row(n, false)).join("")}</ul>` : ""}
      ${gmOnly.length ? `<h4>플레이어 개인 메모 <small>(GM만 보여요)</small></h4><ul>${gmOnly.map(n => row(n, false)).join("")}</ul>` : ""}
      <p class="crafter-option__hint">메모는 기본으로 나와 GM만 볼 수 있어요. <i class="fa-solid fa-share-nodes"></i> 버튼으로 모두 또는 특정 사람에게 보여 줄 수 있어요.</p>`;
  };
  w.body.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.new) createNote(b.dataset.new);
    else if (b.dataset.toggle) setOpen(b.dataset.toggle, !isOpen(b.dataset.toggle));
    else if (b.dataset.share) editShare(b.dataset.share);
    else if (b.dataset.del) deleteNote(b.dataset.del);
    else if (b.dataset.all) notes.forEach(n => setOpen(n.id, b.dataset.all === "1"));
    w.render();
  });
  w.render();
}

const isOpen = id => find(id)?.open ?? !!views[id]?.open;

function setOpen(id, open) {
  const mine = find(id);
  if (mine) { mine.open = open; save(); }
  else { views[id] = { ...(views[id] ?? {}), open }; saveViews(); }
  const el = document.getElementById(`crafter-note-${id}`);
  if (open && !el) { const n = mine ?? sharedNote(id); if (n && canSee(n)) mountNote(n); }
  if (!open) el?.remove();
  refreshList();
}

/* ───────── 기능 정의 ───────── */

export const notesFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, { scope: "client", config: false, type: Array, default: [] });
    game.settings.register(MODULE_ID, VIEWS, { scope: "client", config: false, type: Object, default: {} });
    registerStringSettings();
    registerStore(STORE, {
      canWrite: (user, op, item, prev) => op === "remove"
        ? (user.isGM || prev?.owner === user.id)
        : (item?.owner === user.id && (!prev || prev.owner === user.id))
    });
    Hooks.on(storeHook(STORE), () => {
      if (!game.ready || !isEnabled(FEATURE)) return;
      syncOthers();
      announceShares();
      refreshList();
    });
    Hooks.on("userConnected", () => { if (game.ready && isEnabled(FEATURE)) scheduleMirror(); });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-note-sticky", title: "새 메모", sub: "화면에 메모 붙이기", open: () => createNote() });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-list", title: "메모 목록", sub: "보이기·공개·삭제, 공개받은 메모", open: openList });
  },
  enable() {
    whenReady(() => {
      if (!isEnabled(FEATURE)) return;
      notes = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? []);
      notes.forEach(n => { n.owner ??= me(); n.share ??= "private"; n.users ??= []; });
      views = foundry.utils.deepClone(game.settings.get(MODULE_ID, VIEWS) ?? {});
      loadLinks();
      notes.filter(n => n.open).forEach(n => { if (!document.getElementById(`crafter-note-${n.id}`)) mountNote(n); });
      syncOthers();
      announceShares();
      scheduleMirror(2000);
      refreshRecordsButton();
    });
  },
  disable() {
    whenReady(() => {
      document.querySelectorAll(".crafter-note, #crafter-notes-list").forEach(el => el.remove());
      clearStrings();
      refreshRecordsButton();
    });
  }
};
