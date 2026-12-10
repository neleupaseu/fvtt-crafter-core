import { isEnabled } from "../features/registry.mjs";
import { dockSlot, cleanupDock, bindMenuKeys, esc } from "./overlay.mjs";

/**
 * 도크의 항목형 메뉴 버튼(기록·도구)을 만든다. 각 기능이 register로 자기 항목을 넣는다.
 * entry = { feature, icon, title, sub, open, visible? }
 * place(row, item): 도크 줄에서 이 버튼을 놓을 자리
 */
export function createEntryMenu({ btnId, menuId, icon, label, tooltip, place }) {
  const entries = [];
  const visible = () => entries.filter(e => isEnabled(e.feature) && (e.visible?.() ?? true));

  function refresh() {
    if (!game.ready) return;
    const existing = document.getElementById(btnId);
    if (!visible().length) {
      close();
      existing?.closest(".crafter-dock__item")?.remove();
      cleanupDock();
      return;
    }
    if (existing) return;
    const item = document.createElement("div");
    item.className = "crafter-dock__item";
    item.innerHTML = `<button type="button" id="${btnId}" class="crafter-dock-btn" aria-haspopup="true" aria-expanded="false" data-tooltip="${esc(tooltip)}">
      <i class="${icon}"></i><span>${esc(label)}</span></button>`;
    place(dockSlot("row"), item);
    item.querySelector("button").addEventListener("click", toggle);
  }

  function toggle() {
    if (document.getElementById(menuId)) return close();
    const btn = document.getElementById(btnId);
    const menu = document.createElement("div");
    menu.id = menuId;
    menu.className = "crafter-dock-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    menu.innerHTML = visible().map(e => `
      <button type="button" role="menuitem" class="crafter-card-tile tone-info" data-i="${entries.indexOf(e)}">
        <i class="${e.icon}"></i><strong>${esc(e.title)}</strong><small>${esc(e.sub)}</small></button>`).join("");
    btn.closest(".crafter-dock__item").append(menu);
    btn.setAttribute("aria-expanded", "true");
    menu.addEventListener("click", ev => {
      const i = ev.target.closest("[data-i]")?.dataset.i;
      if (i == null) return;
      close();
      entries[Number(i)].open();
    });
    bindMenuKeys(menu, btn, close);
    setTimeout(() => document.addEventListener("mousedown", outside), 0);
  }
  function outside(ev) { if (!ev.target.closest(`#${menuId}, #${btnId}`)) close(); }
  function close() {
    document.getElementById(menuId)?.remove();
    document.getElementById(btnId)?.setAttribute("aria-expanded", "false");
    document.removeEventListener("mousedown", outside);
  }

  return { register: entry => entries.push(entry), refresh };
}
