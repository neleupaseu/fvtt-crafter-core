import { registerBoardPart, board } from "./board.mjs";
import { esc } from "../../ui/overlay.mjs";

/**
 * 보드 검색: 제목·내용·뒷면·서류 칸에서 찾는다. 맞는 카드는 밝게, 나머지는 흐리게.
 * Enter로 다음 카드로 화면을 옮기고, 서랍·서류 더미 속에서 찾은 파일은 아래에 따로 보여 준다. Esc로 닫는다.
 */

let open = false, query = "", at = -1;

const textOf = c => [c.title, c.body, c.back, ...(c.fields ? Object.values(c.fields) : [])]
  .filter(v => typeof v === "string").join(" ").toLowerCase();
const matches = () => {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return board.cards().filter(c => textOf(c).includes(q));
};

function renderBar() {
  const host = board.root?.querySelector(".crafter-board");
  if (!host) return;
  board.root.querySelector("[data-search]")?.classList.toggle("is-on", open);
  let bar = host.querySelector(".cb-search");
  if (!open) { bar?.remove(); return; }
  if (!bar) {
    bar = board.doc().createElement("div");
    bar.className = "cb-search";
    bar.setAttribute("role", "search");
    bar.innerHTML = `<i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
      <input type="text" placeholder="카드 찾기 (제목·내용)" aria-label="카드 찾기">
      <span class="cb-search__count" aria-live="polite"></span>
      <button type="button" data-search-close title="닫기 (Esc)" aria-label="검색 닫기"><i class="fa-solid fa-xmark"></i></button>
      <div class="cb-search__inside"></div>`;
    host.append(bar);
    const input = bar.querySelector("input");
    input.value = query;
    input.addEventListener("input", () => { query = input.value; at = -1; board.render(); });
    input.addEventListener("keydown", ev => {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); }
      else if (ev.key === "Enter") { ev.preventDefault(); jump(ev.shiftKey ? -1 : 1); }
    });
    bar.addEventListener("click", ev => {
      if (ev.target.closest("[data-search-close]")) return close();
      const f = ev.target.closest("[data-find-in]");
      if (f) board.root.querySelector(`[data-container="${f.dataset.findIn}"]`)?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    setTimeout(() => input.focus(), 0);
  }
}

function jump(dir) {
  const list = matches().filter(c => !c.in);
  if (!list.length) return;
  at = (at + dir + list.length) % list.length;
  const el = board.cardEl(list[at].id);
  if (!el) return;
  board.root.querySelectorAll(".cb-card.is-found-now").forEach(e => e.classList.remove("is-found-now"));
  el.classList.add("is-found-now");
  board.centerOn?.(list[at]);
}

function close() {
  open = false; query = ""; at = -1;
  board.root?.querySelector(".crafter-board")?.classList.remove("is-searching");
  board.root?.querySelectorAll(".cb-card.is-found, .cb-card.is-found-now").forEach(e => e.classList.remove("is-found", "is-found-now"));
  renderBar();
  board.root?.querySelector(".cb-viewport")?.focus({ preventScroll: true });
}

function render() {
  renderBar();
  const host = board.root?.querySelector(".crafter-board");
  if (!host) return;
  const q = open && query.trim();
  host.classList.toggle("is-searching", !!q);
  const hit = new Set(q ? matches().map(c => c.id) : []);
  for (const el of host.querySelectorAll(".cb-cards > .cb-card")) el.classList.toggle("is-found", hit.has(el.dataset.id));
  const bar = host.querySelector(".cb-search");
  if (!bar) return;
  const list = q ? matches() : [];
  const out = list.filter(c => !c.in).length, inside = list.filter(c => c.in);
  bar.querySelector(".cb-search__count").textContent = q ? (list.length ? `${out}장${inside.length ? ` · 서랍 속 ${inside.length}` : ""}` : "없어요") : "";
  const html = inside.slice(0, 6).map(c => `<button type="button" data-find-in="${esc(c.in)}"><i class="fa-solid fa-folder"></i> ${esc((c.title || "제목 없음").slice(0, 20))}</button>`).join("");
  const box = bar.querySelector(".cb-search__inside");
  if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
}

registerBoardPart({
  id: "search",
  render,
  toolbar: () => `<button type="button" data-search><i class="fa-solid fa-magnifying-glass"></i> 찾기</button>`,
  onToolbar: b => { if (b.hasAttribute("data-search")) { if (open) close(); else { open = true; board.render(); } } },
  onClose: () => { open = false; query = ""; at = -1; }
});
