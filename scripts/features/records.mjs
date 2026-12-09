import { isEnabled } from "./registry.mjs";
import { dockSlot, cleanupDock } from "../ui/overlay.mjs";

/**
 * 도크의 '기록' 버튼: 단서 보드, 위키, 메모장을 한곳에서 연다.
 * 각 기능이 entries에 자기 항목을 등록한다.
 */
const entries = [];
export function registerRecordEntry(entry) { entries.push(entry); }

export function refreshRecordsButton() {
  if (!game.ready) return;
  const visible = entries.filter(e => isEnabled(e.feature));
  const existing = document.getElementById("crafter-records-btn");
  if (!visible.length) {
    existing?.closest(".crafter-dock__item")?.remove();
    cleanupDock();
    return;
  }
  if (existing) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-records-btn" class="crafter-dock-btn" aria-haspopup="true" aria-expanded="false" data-tooltip="단서·위키·메모">
    <i class="fa-solid fa-book-open"></i><span>기록</span></button>`;
  const row = dockSlot("row");
  const cards = row.querySelector("#crafter-cards-btn")?.closest(".crafter-dock__item");
  const stage = row.querySelector("#crafter-stage-btn")?.closest(".crafter-dock__item");
  if (stage) stage.before(item); else if (cards) cards.after(item); else row.prepend(item);
  item.querySelector("button").addEventListener("click", toggleMenu);
}

function toggleMenu() {
  const old = document.getElementById("crafter-records-menu");
  if (old) return closeMenu();
  const btn = document.getElementById("crafter-records-btn");
  const menu = document.createElement("div");
  menu.id = "crafter-records-menu";
  menu.className = "crafter-dock-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = entries.filter(e => isEnabled(e.feature)).map((e, i) => `
    <button type="button" role="menuitem" class="crafter-card-tile tone-info" data-i="${entries.indexOf(e)}">
      <i class="${e.icon}"></i><strong>${e.title}</strong><small>${e.sub}</small></button>`).join("");
  btn.closest(".crafter-dock__item").append(menu);
  btn.setAttribute("aria-expanded", "true");
  menu.addEventListener("click", ev => {
    const i = ev.target.closest("[data-i]")?.dataset.i;
    if (i == null) return;
    closeMenu();
    entries[Number(i)].open();
  });
  setTimeout(() => document.addEventListener("mousedown", outside), 0);
}
function outside(ev) { if (!ev.target.closest("#crafter-records-menu, #crafter-records-btn")) closeMenu(); }
function closeMenu() {
  document.getElementById("crafter-records-menu")?.remove();
  document.getElementById("crafter-records-btn")?.setAttribute("aria-expanded", "false");
  document.removeEventListener("mousedown", outside);
}
