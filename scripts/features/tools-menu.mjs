import { isEnabled } from "./registry.mjs";
import { dockSlot, cleanupDock } from "../ui/overlay.mjs";

/**
 * 도크의 '도구' 버튼: 타이머처럼 진행 중에 잠깐 꺼내 쓰는 도구를 모은다.
 * 각 기능이 registerToolEntry로 자기 항목을 등록한다. (기록 버튼과 같은 모양)
 */
const entries = [];
export function registerToolEntry(entry) { entries.push(entry); }

const visibleEntries = () => entries.filter(e => isEnabled(e.feature) && (e.visible?.() ?? true));

export function refreshToolsButton() {
  if (!game.ready) return;
  const existing = document.getElementById("crafter-tools-btn");
  if (!visibleEntries().length) {
    closeMenu();
    existing?.closest(".crafter-dock__item")?.remove();
    cleanupDock();
    return;
  }
  if (existing) return;
  const item = document.createElement("div");
  item.className = "crafter-dock__item";
  item.innerHTML = `<button type="button" id="crafter-tools-btn" class="crafter-dock-btn" aria-haspopup="true" aria-expanded="false" data-tooltip="타이머 등 도구">
    <i class="fa-solid fa-toolbox"></i><span>도구</span></button>`;
  const row = dockSlot("row");
  // 순서: 카드 · 기록 · 연출 · 도구
  const after = ["#crafter-stage-btn", "#crafter-records-btn", "#crafter-cards-btn"]
    .map(sel => row.querySelector(sel)?.closest(".crafter-dock__item")).find(Boolean);
  if (after) after.after(item); else row.prepend(item);
  item.querySelector("button").addEventListener("click", toggleMenu);
}

function toggleMenu() {
  if (document.getElementById("crafter-tools-menu")) return closeMenu();
  const btn = document.getElementById("crafter-tools-btn");
  const menu = document.createElement("div");
  menu.id = "crafter-tools-menu";
  menu.className = "crafter-dock-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = visibleEntries().map(e => `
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
function outside(ev) { if (!ev.target.closest("#crafter-tools-menu, #crafter-tools-btn")) closeMenu(); }
function closeMenu() {
  document.getElementById("crafter-tools-menu")?.remove();
  document.getElementById("crafter-tools-btn")?.setAttribute("aria-expanded", "false");
  document.removeEventListener("mousedown", outside);
}
