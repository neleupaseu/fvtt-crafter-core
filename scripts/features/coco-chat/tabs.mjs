import { MODULE_ID } from "../../constants.mjs";
import { registerStore, getItems, upsertItem, removeItem, storeHook, newId } from "../../net/world-store.mjs";
import { esc, confirmBox } from "../../ui/overlay.mjs";
import { on, flagOf, isDM, chatVisible, loadLocal, saveLocal, popover, closePopover } from "./shared.mjs";

/**
 * 채팅 탭 (메인 · 정보 · 잡담 …). 코코포리아처럼 대화 목록과 입력란 사이에 놓인다.
 * 탭 목록은 월드 공용(누구나 추가·이름 바꾸기·삭제), 지금 보는 탭과 안 읽은 수는 사람마다 따로.
 * 메시지는 보낸 사람이 보고 있던 탭에 속한다(flags.crafter-core.tab). 탭이 지워지면 메인으로 보인다.
 */
const STORE = "chatTabs";
export const MAIN = "main";

let active = loadLocal("chatTab", MAIN);
const unread = new Map();          // 탭 id → 안 읽은 수
let muted = new Set(loadLocal("chatTabMuted", []));
let styleEl = null;

export function listTabs() {
  const items = getItems(STORE);
  const main = items.find(t => t.id === MAIN);
  const rest = items.filter(t => t.id !== MAIN && !t.deleted).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  return [{ id: MAIN, name: main?.name || "메인" }, ...rest];
}
const exists = id => listTabs().some(t => t.id === id);

export const activeTab = () => (exists(active) ? active : MAIN);

/** 이 메시지가 속한 탭 */
export function tabOf(message) {
  const t = flagOf(message, "tab");
  return t && exists(t) ? t : MAIN;
}

export function totalUnread() {
  let n = 0;
  for (const [id, c] of unread) if (exists(id)) n += c;
  return n;
}

/* ───────── 그리기 ───────── */

const badge = n => n > 0 ? `<span class="cc-count" aria-label="안 읽은 메시지 ${n}개">${n > 99 ? "99+" : n}</span>` : "";

export function tabsHTML() {
  const cur = activeTab();
  return `<div class="cc-chat-tabs__scroll" role="tablist" aria-label="채팅 탭">` + listTabs().map(t => `<button type="button" class="cc-chat-tab${t.id === cur ? " is-on" : ""}" role="tab" aria-selected="${t.id === cur}"
      data-tab="${esc(t.id)}" aria-description="이름 변경: 더블클릭 / 메뉴: 우클릭">
      <span class="cc-chat-tab__name">${esc(t.name)}</span>${muted.has(t.id) ? `<i class="fa-solid fa-bell-slash cc-chat-tab__mute" aria-label="알림 꺼짐"></i>` : badge(unread.get(t.id) ?? 0)}</button>`).join("")
    + `</div><button type="button" class="cc-chat-tab-add" data-tab-add aria-label="탭 추가" data-tooltip="탭 추가"><i class="fa-solid fa-plus"></i></button>`;
}

export function renderTabs() {
  const html = tabsHTML();
  for (const bar of document.querySelectorAll(".cc-chat-tabs")) {
    if (bar.querySelector(".cc-chat-tab__rename")) continue;   // 이름을 고치는 중
    if (bar._ccHTML === html) continue;                       // 바뀐 게 없으면 건드리지 않는다(관찰자 되먹임 방지)
    bar._ccHTML = html;
    bar.innerHTML = html;
    fitTabs(bar);
  }
  applyFilter();
  renderTotal();
}

/** 탭이 많아 넘치면: 지금 탭이 보이게 굴리고, 넘친 쪽 가장자리를 흐리게 */
function fitTabs(bar) {
  const sc = bar.querySelector(".cc-chat-tabs__scroll");
  if (!sc) return;
  sc.querySelector(".cc-chat-tab.is-on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  edgeTabs(sc);
}
function edgeTabs(sc) {
  const max = sc.scrollWidth - sc.clientWidth;
  sc.classList.toggle("is-left", sc.scrollLeft > 2);
  sc.classList.toggle("is-right", sc.scrollLeft < max - 2);
}

/** 지금 탭이 아닌 메시지 숨기기 */
function applyFilter() {
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "cc-chat-tab-filter";
    document.head.append(styleEl);
  }
  const cur = activeTab().replace(/[^\w-]/g, "");
  styleEl.textContent = on() ? `html.crafter-cocochat .chat-message.cc-msg:not([data-cc-tab="${cur}"]) { display: none !important; }` : "";
}

/** 접힌 사이드바의 채팅 아이콘에 모든 탭의 안 읽은 수 합계 */
function renderTotal() {
  const n = on() ? totalUnread() : 0;
  for (const btn of document.querySelectorAll('#sidebar-tabs [data-tab="chat"], #sidebar [data-action="tab"][data-tab="chat"], .sidebar-tabs [data-tab="chat"]')) {
    let b = btn.querySelector(".cc-count");
    if (!n) { b?.remove(); continue; }
    if (!b) { b = document.createElement("span"); b.className = "cc-count cc-count--corner"; btn.append(b); }
    const t = n > 99 ? "99+" : String(n);
    if (b.textContent !== t) b.textContent = t;
    b.setAttribute("aria-label", `안 읽은 메시지 ${n}개`);
  }
}

export function setActive(id) {
  active = exists(id) ? id : MAIN;
  saveLocal("chatTab", active);
  unread.delete(active);
  renderTabs();
  // 숨겨졌던 메시지가 보이면 맨 아래로
  requestAnimationFrame(() => { try { ui.chat?.scrollBottom?.({ waitImages: true }); } catch { /* */ } });
}

/* ───────── 안 읽은 수 ───────── */

export function countNew(message) {
  if (!on() || !message.visible || isDM(message)) return;
  if (message.author?.id === game.user.id) return;
  const t = tabOf(message);
  if (muted.has(t)) return;
  if (t === activeTab() && chatVisible()) return;
  unread.set(t, (unread.get(t) ?? 0) + 1);
  renderTabs();
}

/** 채팅이 다시 보이면 지금 탭은 읽은 것으로 */
export function onChatShown() {
  if (chatVisible() && unread.has(activeTab())) { unread.delete(activeTab()); renderTabs(); }
}

/* ───────── 편집 ───────── */

async function addTab() {
  const tabs = listTabs();
  const id = newId();
  await upsertItem(STORE, { id, name: `탭 ${tabs.length + 1}`, order: Date.now() });
  setActive(id);
  setTimeout(() => startRename(id), 150);
}

function startRename(id) {
  const btn = document.querySelector(`.cc-chat-tabs .cc-chat-tab[data-tab="${CSS.escape(id)}"]`);
  if (!btn) return;
  const cur = listTabs().find(t => t.id === id)?.name ?? "";
  const input = document.createElement("input");
  input.type = "text";
  input.className = "cc-chat-tab__rename";
  input.value = cur;
  input.maxLength = 20;
  input.setAttribute("aria-label", "탭 이름");
  btn.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async save => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    input.remove();
    btn.closest(".cc-chat-tabs")._ccHTML = null;
    if (save && name && name !== cur) await upsertItem(STORE, { id, name, ...(id === MAIN ? {} : {}) });
    renderTabs();
  };
  input.addEventListener("keydown", ev => {
    ev.stopPropagation();
    if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
    if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("click", ev => ev.stopPropagation());
}

async function moveTab(id, dir) {
  const rest = listTabs().filter(t => t.id !== MAIN);
  const i = rest.findIndex(t => t.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rest.length) return;
  [rest[i], rest[j]] = [rest[j], rest[i]];
  await Promise.all(rest.map((t, k) => upsertItem(STORE, { id: t.id, name: t.name, order: k })));
}

async function deleteTab(id) {
  if (id === MAIN) return;
  const name = listTabs().find(t => t.id === id)?.name ?? "";
  const ok = await confirmBox({ title: "탭 삭제", icon: "fa-solid fa-trash", danger: true, confirmLabel: "삭제",
    text: `"${name}" 탭을 지울까요?`, hint: "이 탭의 메시지는 지워지지 않고 메인 탭에서 보여요." });
  if (!ok) return;
  await removeItem(STORE, id);
  if (active === id) setActive(MAIN);
}

function tabMenu(btn) {
  const id = btn.dataset.tab;
  const isMain = id === MAIN;
  const rest = listTabs().filter(t => t.id !== MAIN);
  const i = rest.findIndex(t => t.id === id);
  const pop = popover(btn, `
    <button type="button" data-do="rename"><i class="fa-solid fa-pen"></i>이름 바꾸기</button>
    ${!isMain && i > 0 ? `<button type="button" data-do="left"><i class="fa-solid fa-arrow-left"></i>왼쪽으로 옮기기</button>` : ""}
    ${!isMain && i < rest.length - 1 ? `<button type="button" data-do="right"><i class="fa-solid fa-arrow-right"></i>오른쪽으로 옮기기</button>` : ""}
    <button type="button" data-do="mute"><i class="fa-solid ${muted.has(id) ? "fa-bell" : "fa-bell-slash"}"></i>${muted.has(id) ? "알림 켜기" : "알림 끄기"}</button>
    ${isMain ? "" : `<button type="button" data-do="delete" class="is-danger"><i class="fa-solid fa-trash"></i>탭 삭제</button>`}`, { className: "cc-menu" });
  pop.el.addEventListener("click", ev => {
    const b = ev.target.closest("[data-do]");
    if (!b) return;
    closePopover();
    const act = b.dataset.do;
    if (act === "rename") startRename(id);
    else if (act === "left") moveTab(id, -1);
    else if (act === "right") moveTab(id, 1);
    else if (act === "delete") deleteTab(id);
    else if (act === "mute") {
      if (muted.has(id)) muted.delete(id); else { muted.add(id); unread.delete(id); }
      saveLocal("chatTabMuted", [...muted]);
      renderTabs();
    }
  });
}

function bindBar(bar) {
  if (bar.dataset.bound) return;
  bar.dataset.bound = "1";
  bar.addEventListener("click", ev => {
    if (ev.target.closest("[data-tab-add]")) return void addTab();
    const t = ev.target.closest(".cc-chat-tab");
    if (t && !t.querySelector("input")) setActive(t.dataset.tab);
  });
  bar.addEventListener("dblclick", ev => {
    const t = ev.target.closest(".cc-chat-tab");
    if (t && !t.querySelector("input")) startRename(t.dataset.tab);
  });
  bar.addEventListener("contextmenu", ev => {
    const t = ev.target.closest(".cc-chat-tab");
    if (!t) return;
    ev.preventDefault();
    tabMenu(t);
  });
  // 탭 설명은 2초 동안 가만히 올려 두었을 때만 띄운다(움직이면 다시 센다)
  const TIP = "이름 변경: 더블클릭 / 메뉴: 우클릭";
  let tipTimer = null, tipEl = null;
  const hideTip = () => {
    clearTimeout(tipTimer); tipTimer = null;
    if (tipEl) { try { game.tooltip?.deactivate(); } catch { /* */ } tipEl = null; }
  };
  const arm = ev => {
    const t = ev.target.closest(".cc-chat-tab");
    if (!t) return hideTip();
    if (t === tipEl) return;
    hideTip();
    tipTimer = setTimeout(() => {
      if (!t.isConnected || !t.matches(":hover")) return;
      tipEl = t;
      try { game.tooltip?.activate(t, { text: TIP, direction: "UP" }); } catch { /* */ }
    }, 2000);
  };
  bar.addEventListener("pointermove", arm);
  bar.addEventListener("pointerleave", hideTip);
  bar.addEventListener("pointerdown", hideTip);
  // 세로 휠로 탭 줄을 가로로 굴린다
  bar.addEventListener("wheel", ev => {
    const sc = bar.querySelector(".cc-chat-tabs__scroll");
    if (!sc || sc.scrollWidth <= sc.clientWidth || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return;
    ev.preventDefault();
    sc.scrollLeft += ev.deltaY;
  }, { passive: false });
  bar.addEventListener("scroll", ev => { if (ev.target.classList?.contains("cc-chat-tabs__scroll")) edgeTabs(ev.target); }, true);
  bar.addEventListener("keydown", ev => {
    const t = ev.target.closest(".cc-chat-tab");
    if (!t || !["ArrowLeft", "ArrowRight", "F2"].includes(ev.key)) return;
    if (ev.key === "F2") return void startRename(t.dataset.tab);
    const all = [...bar.querySelectorAll(".cc-chat-tab")];
    const next = all[(all.indexOf(t) + (ev.key === "ArrowRight" ? 1 : -1) + all.length) % all.length];
    next?.focus();
    next?.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
}

/** 입력란 위에 붙일 탭 줄 */
export function createTabBar() {
  const bar = document.createElement("div");
  bar.className = "cc-chat-tabs";
  bar.innerHTML = bar._ccHTML = tabsHTML();
  bindBar(bar);
  requestAnimationFrame(() => fitTabs(bar));
  return bar;
}

export function setupTabs() {
  registerStore(STORE, { canWrite: () => true });
  Hooks.on(storeHook(STORE), () => renderTabs());
}

export function refreshTabsState() {
  applyFilter();
  renderTotal();
}
