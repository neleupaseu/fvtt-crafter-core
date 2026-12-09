import { MODULE_ID } from "../constants.mjs";
import { isEnabled, getFeatureState } from "./registry.mjs";
import { esc, whenReady } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { registerRecordEntry, refreshRecordsButton } from "./records.mjs";
import { newId } from "../net/world-store.mjs";

/**
 * 개인 메모장: 나만 보는 메모를 여러 장 띄워 두고 화면 어디든 옮긴다.
 * 스타일은 메모마다 고른다: 메모장(심플) / 포스트잇 / 창(Foundry 기본 창과 비슷).
 * 이 브라우저에만 저장된다(다른 사람은 볼 수 없음).
 */
const FEATURE = "notes";
const SETTING = "notes";
export const NOTE_STYLES = { simple: "메모장", postit: "포스트잇", window: "창" };
const POSTIT_COLORS = ["#FFF3A3", "#FFD6E0", "#CDEFC8", "#CFE6FF", "#E4D7FF", "#FFE0B8"];

const load = () => foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTING) ?? []);
let notes = [];
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => game.settings.set(MODULE_ID, SETTING, notes), 400);
}
const find = id => notes.find(n => n.id === id);

export function createNote(style) {
  const n = {
    id: newId(), title: "메모", text: "",
    style: style ?? getFeatureState(FEATURE).options.defaultStyle ?? "postit",
    color: POSTIT_COLORS[notes.length % POSTIT_COLORS.length],
    x: 120 + (notes.length % 6) * 28, y: 100 + (notes.length % 6) * 28, w: 260, h: 240, open: true
  };
  notes.push(n);
  save();
  mountNote(n);
}

function mountNote(n) {
  const head = `<input type="text" class="crafter-note__title" value="${esc(n.title)}" maxlength="40" aria-label="메모 제목">
    <button type="button" class="crafter-note__btn" data-menu aria-label="메모 설정" title="스타일·색·삭제"><i class="fa-solid fa-ellipsis"></i></button>`;
  const w = floatingWindow({
    id: `crafter-note-${n.id}`, title: "", icon: "fa-solid fa-note-sticky",
    className: `crafter-note style-${n.style}`, x: n.x, y: n.y, w: n.w, h: n.h, headerExtra: head,
    onClose: () => { const cur = find(n.id); if (cur) { cur.open = false; save(); } },
    onMove: r => { const cur = find(n.id); if (cur) { Object.assign(cur, r); save(); } }
  });
  w.el.style.setProperty("--note", n.color);
  w.el.querySelector(".crafter-window__head h3").remove();
  w.body.innerHTML = `<textarea class="crafter-note__text" placeholder="여기에 적어 두세요…" spellcheck="false">${esc(n.text)}</textarea>`;
  w.body.querySelector("textarea").addEventListener("input", ev => { find(n.id).text = ev.target.value; save(); });
  w.el.querySelector(".crafter-note__title").addEventListener("input", ev => { find(n.id).title = ev.target.value; save(); });
  w.el.querySelector("[data-menu]").addEventListener("click", ev => noteMenu(n.id, ev.currentTarget));
}

function noteMenu(id, anchor) {
  document.querySelector(".crafter-note-menu")?.remove();
  const n = find(id);
  const m = document.createElement("div");
  m.className = "crafter-note-menu";
  m.innerHTML = `<div class="crafter-note-menu__label">스타일</div>
    ${Object.entries(NOTE_STYLES).map(([k, v]) => `<button type="button" data-style="${k}" class="${n.style === k ? "is-on" : ""}">${v}</button>`).join("")}
    <div class="crafter-note-menu__label">포스트잇 색</div>
    <div class="crafter-note-menu__colors">${POSTIT_COLORS.map(c => `<button type="button" data-color="${c}" style="--sw:${c}" class="${n.color === c ? "is-on" : ""}" aria-label="${c}"></button>`).join("")}</div>
    <button type="button" data-delete class="is-danger"><i class="fa-solid fa-trash"></i> 메모 지우기</button>`;
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = `${Math.min(window.innerWidth - 200, r.left)}px`;
  m.style.top = `${r.bottom + 4}px`;
  const close = () => { m.remove(); document.removeEventListener("mousedown", outside, true); };
  const outside = ev => { if (!ev.target.closest(".crafter-note-menu")) close(); };
  setTimeout(() => document.addEventListener("mousedown", outside, true), 0);
  m.addEventListener("click", ev => {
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
    } else if (b.hasAttribute("data-delete")) {
      if (n.text.trim() && !window.confirm("이 메모를 지울까요?")) return close();
      notes = notes.filter(x => x.id !== id);
      el?.remove();
    }
    save();
    close();
  });
}

/* ───────── 메모 목록 ───────── */

function openList() {
  const w = floatingWindow({ id: "crafter-notes-list", title: "내 메모", icon: "fa-solid fa-note-sticky", className: "crafter-noteslist", w: 340, h: 380 });
  const render = () => {
    w.body.innerHTML = `<div class="crafter-noteslist__new">${Object.entries(NOTE_STYLES).map(([k, v]) =>
      `<button type="button" data-new="${k}"><i class="fa-solid fa-plus"></i> ${v}</button>`).join("")}</div>
      <ul>${notes.map(n => `<li><span class="crafter-noteslist__dot" style="background:${n.style === "postit" ? n.color : "var(--o-mu)"}"></span>
        <span class="crafter-noteslist__name">${esc(n.title || "메모")}</span><small>${NOTE_STYLES[n.style]}</small>
        <button type="button" class="crafter-icon-btn" data-toggle="${n.id}" title="${n.open ? "숨기기" : "보이기"}"><i class="fa-solid ${n.open ? "fa-eye" : "fa-eye-slash"}"></i></button></li>`).join("")
        || `<li class="crafter-noteslist__empty">메모가 없어요. 위에서 새로 만들어 보세요.</li>`}</ul>
      ${notes.length ? `<div class="crafter-noteslist__all"><button type="button" class="crafter-link" data-all="1">모두 보이기</button><button type="button" class="crafter-link" data-all="0">모두 숨기기</button></div>` : ""}
      <p class="crafter-option__hint">메모는 이 브라우저에만 저장되고 다른 사람은 볼 수 없어요.</p>`;
    w.body.querySelectorAll("[data-new]").forEach(b => b.addEventListener("click", () => { createNote(b.dataset.new); render(); }));
    w.body.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => { setOpen(find(b.dataset.toggle), !find(b.dataset.toggle).open); render(); }));
    w.body.querySelectorAll("[data-all]").forEach(b => b.addEventListener("click", () => { notes.forEach(n => setOpen(n, b.dataset.all === "1")); render(); }));
  };
  render();
}

function setOpen(n, open) {
  if (!n) return;
  n.open = open;
  const el = document.getElementById(`crafter-note-${n.id}`);
  if (open && !el) mountNote(n);
  if (!open) el?.remove();
  save();
}

export const notesFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, { scope: "client", config: false, type: Array, default: [] });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-note-sticky", title: "새 메모", sub: "화면에 메모 붙이기", open: () => createNote() });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-list", title: "메모 목록", sub: "보이기·숨기기·스타일별 새 메모", open: openList });
  },
  enable() {
    whenReady(() => {
      if (!isEnabled(FEATURE)) return;
      notes = load();
      notes.filter(n => n.open).forEach(n => { if (!document.getElementById(`crafter-note-${n.id}`)) mountNote(n); });
      refreshRecordsButton();
    });
  },
  disable() {
    whenReady(() => {
      document.querySelectorAll(".crafter-note, #crafter-notes-list").forEach(el => el.remove());
      refreshRecordsButton();
    });
  }
};
