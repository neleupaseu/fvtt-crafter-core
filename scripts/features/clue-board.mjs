import { isEnabled, getFeatureState } from "./registry.mjs";
import { registerStore, getItems, getItem, upsertItem, removeItem, storeHook, newId } from "../net/world-store.mjs";
import { esc, whenReady, formModal } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { registerRecordEntry, refreshRecordsButton } from "./records.mjs";
import { linkify } from "./wiki.mjs";
import { board, openBoard } from "./board/board.mjs";
import { newId as boardId } from "../net/world-store.mjs";

/**
 * 단서 보드: 탐사형 세션용 칸반.
 * 발견한 단서 / 미해결 질문 / 해결됨, 세 칸 사이를 끌어서 옮긴다. GM 전용(비공개) 카드도 둘 수 있다.
 * 0.29부터 수사 보드로 합치는 중: GM은 '수사 보드로 옮기기'로 단서를 보드 메모로 옮긴다(단서 보드 데이터는 그대로 남는다).
 */
const FEATURE = "clue-board";
const KEY = "clues";
const COLUMNS = [
  { id: "clue", title: "발견한 단서", icon: "fa-solid fa-magnifying-glass", hint: "찾아낸 사실, 물건, 증언" },
  { id: "open", title: "미해결 질문", icon: "fa-solid fa-circle-question", hint: "아직 풀리지 않은 의문" },
  { id: "solved", title: "해결됨", icon: "fa-solid fa-circle-check", hint: "답을 찾은 것" }
];

const canSee = c => !c.secret || game.user.isGM;
const canEdit = () => game.user.isGM || getFeatureState(FEATURE).options.playersEdit;

let win = null;
let filter = "";

export function openClueBoard() {
  if (!isEnabled(FEATURE)) return;
  if (!win?.el.isConnected) {
    win = floatingWindow({ id: "crafter-clues", title: "단서 보드", icon: "fa-solid fa-thumbtack", className: "crafter-clues", w: 860, h: 560,
      onClose: () => { win = null; } });
  }
  render();
}

function render() {
  if (!win?.el.isConnected) return;
  const q = filter.trim().toLowerCase();
  const cards = getItems(KEY).filter(canSee)
    .filter(c => !q || `${c.title} ${c.text}`.toLowerCase().includes(q))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const edit = canEdit();
  win.body.innerHTML = `<div class="crafter-clues__bar">
      <input type="search" aria-label="단서 검색" placeholder="단서 검색" value="${esc(filter)}" data-search>
      <span class="crafter-option__hint">${edit ? "카드를 끌어서 다른 칸으로 옮길 수 있어요." : "GM만 편집할 수 있어요."}</span>
      ${game.user.isGM ? `<button type="button" data-to-board title="단서를 수사 보드의 메모로 옮겨요. 미해결은 ? 도장, 해결됨은 O 도장, GM 전용은 숨긴 카드가 돼요."><i class="fa-solid fa-thumbtack"></i> 수사 보드로 옮기기</button>` : ""}
    </div>
    <div class="crafter-clues__cols">${COLUMNS.map(col => {
      const list = cards.filter(c => (c.status ?? "clue") === col.id);
      return `<section class="crafter-clues__col col-${col.id}" data-col="${col.id}">
        <header><i class="${col.icon}"></i><h4>${col.title}</h4><span class="crafter-panel__count">${list.length}</span>
          ${edit ? `<button type="button" class="crafter-icon-btn" data-add="${col.id}" aria-label="${col.title} 추가" title="추가"><i class="fa-solid fa-plus"></i></button>` : ""}</header>
        <div class="crafter-clues__list">${list.map(cardHTML).join("") || `<p class="crafter-clues__empty">${col.hint}</p>`}</div>
      </section>`;
    }).join("")}</div>`;

  const b = win.body;
  b.querySelector("[data-to-board]")?.addEventListener("click", toBoard);
  b.querySelector("[data-search]").addEventListener("input", ev => {
    filter = ev.target.value;
    const pos = ev.target.selectionStart;
    render();
    const s = win.body.querySelector("[data-search]"); s.focus(); s.setSelectionRange(pos, pos);
  });
  b.querySelectorAll("[data-add]").forEach(btn => btn.addEventListener("click", () => editCard(null, btn.dataset.add)));
  b.querySelectorAll(".crafter-clue").forEach(card => {
    card.addEventListener("dblclick", () => edit && editCard(getItem(KEY, card.dataset.id)));
    card.querySelector("[data-edit]")?.addEventListener("click", () => editCard(getItem(KEY, card.dataset.id)));
    if (!edit) return;
    card.draggable = true;
    card.addEventListener("dragstart", ev => { ev.dataTransfer.setData("text/crafter-clue", card.dataset.id); card.classList.add("is-dragging"); });
    card.addEventListener("dragend", () => card.classList.remove("is-dragging"));
  });
  if (edit) b.querySelectorAll("[data-col]").forEach(col => {
    col.addEventListener("dragover", ev => { if (ev.dataTransfer.types.includes("text/crafter-clue")) { ev.preventDefault(); col.classList.add("is-over"); } });
    col.addEventListener("dragleave", () => col.classList.remove("is-over"));
    col.addEventListener("drop", async ev => {
      col.classList.remove("is-over");
      const id = ev.dataTransfer.getData("text/crafter-clue");
      const c = getItem(KEY, id);
      if (c && c.status !== col.dataset.col) await upsertItem(KEY, { id, status: col.dataset.col });
    });
  });
  b.querySelectorAll(".crafter-clue__text").forEach(linkify);
}

/** 단서를 지금 사건의 수사 보드로 옮긴다: 칸마다 세로로 줄 세우고, 상태는 도장으로 */
async function toBoard() {
  const list = getItems(KEY);
  if (!list.length) return ui.notifications.info("옮길 단서가 없어요.");
  const ok = await formModal({ title: "수사 보드로 옮기기", icon: "fa-solid fa-thumbtack", tone: "info", submitLabel: "옮기기", fields: [],
    intro: `단서 ${list.length}개를 수사 보드의 메모로 옮길까요? 미해결 질문은 ? 도장, 해결됨은 O 도장, GM 전용 단서는 숨긴 카드가 돼요. 단서 보드의 원래 내용은 그대로 남아요.` });
  if (!ok) return;
  const COLORS = { clue: "#FFF3A3", open: "#FFD6C9", solved: "#D8F0C8" };
  const ops = [];
  let z = Math.max(1, ...board.cards().map(c => c.z ?? 1)) + 1;
  COLUMNS.forEach((col, ci) => {
    list.filter(c => (c.status ?? "clue") === col.id).forEach((c, i) => {
      const id = boardId();
      const x = 120 + ci * 560 + (i % 2) * 250, y = 90 + Math.floor(i / 2) * 190;
      ops.push({ op: "upsert", item: { id, kind: "card", type: "note", title: c.title ?? "", body: c.text ?? "", color: COLORS[col.id],
        owner: c.createdBy ?? game.user.id, x: Math.min(x, 1700), y: Math.min(y, 780), w: 220, z: z++, rot: Math.round((Math.random() * 6 - 3) * 10) / 10,
        pin: { style: "pushpin", color: "#D63A3A" }, createdAt: Date.now(), ...(c.secret ? { hidden: true } : {}) } });
      if (col.id !== "clue") ops.push({ op: "upsert", item: { id: boardId(), kind: "stamp", stamp: col.id === "open" ? "question" : "ok", color: "#C0392B",
        scale: 0.55, card: id, x: 150, y: 8, rot: -6, seed: 1, owner: game.user.id, createdAt: Date.now() } });
    });
  });
  await board.batch(ops);
  ui.notifications.info(`단서 ${list.length}개를 수사 보드로 옮겼어요.`);
  win?.close?.();
  openBoard();
}

function cardHTML(c) {
  const author = game.users.get(c.createdBy);
  return `<article class="crafter-clue${c.secret ? " is-secret" : ""}" data-id="${c.id}" tabindex="0">
    <div class="crafter-clue__title">${c.secret ? '<i class="fa-solid fa-eye-slash" title="GM 전용"></i> ' : ""}${esc(c.title)}
      ${canEdit() ? `<button type="button" class="crafter-clue__edit" data-edit aria-label="편집"><i class="fa-solid fa-pen"></i></button>` : ""}</div>
    ${c.text ? `<div class="crafter-clue__text">${esc(c.text).replace(/\n/g, "<br>")}</div>` : ""}
    <div class="crafter-clue__meta">${author ? esc(author.name) : ""}</div>
  </article>`;
}

async function editCard(card, status = "clue") {
  const res = await formModal({
    title: card ? "단서 편집" : "단서 추가", icon: "fa-solid fa-thumbtack", tone: "info", submitLabel: "저장",
    fields: [
      { name: "title", type: "text", label: "제목", value: card?.title ?? "" },
      { name: "text", type: "textarea", label: "내용 (선택)", value: card?.text ?? "", rows: 4 },
      { name: "status", type: "radio", label: "칸", choices: [card?.status ?? status, ...COLUMNS.map(c => c.id).filter(id => id !== (card?.status ?? status))]
        .map(id => ({ value: id, label: COLUMNS.find(c => c.id === id).title })) },
      ...(game.user.isGM ? [{ name: "secret", type: "checkbox", label: "GM 전용 (플레이어에게 안 보여요)", checked: card?.secret }] : []),
      ...(card ? [{ name: "remove", type: "checkbox", label: "이 카드 지우기" }] : [])
    ]
  });
  if (!res) return;
  if (res.remove && card) return removeItem(KEY, card.id);
  if (!res.title) return ui.notifications.warn("제목을 적어 주세요.");
  await upsertItem(KEY, {
    id: card?.id ?? newId(), title: res.title, text: res.text,
    status: res.status || status, secret: game.user.isGM ? !!res.secret : !!card?.secret
  });
}

export const clueBoardFeature = {
  setup() {
    registerStore(KEY, {
      canWrite: (user, op, item, prev) => user.isGM || (getFeatureState(FEATURE).options.playersEdit && !prev?.secret && !item?.secret)
    });
    Hooks.on(storeHook(KEY), () => { if (win) render(); });
    registerRecordEntry({ feature: FEATURE, icon: "fa-solid fa-clipboard-list", title: "단서 보드", sub: "예전 3칸 칸반 (수사 보드로 옮기기)", open: openClueBoard });
    // 0.29에서 기본으로 꺼짐: 단서가 남아 있는데 꺼져 있으면 GM에게 한 번 알린다
    Hooks.once("ready", () => setTimeout(() => {
      if (!game.user.isGM || isEnabled(FEATURE) || !getItems(KEY).length) return;
      ui.notifications.info(`단서 보드에 단서 ${getItems(KEY).length}개가 남아 있어요. 단서 보드는 이제 기본으로 꺼져 있어요. 기능 관리 > 기록에서 '단서 보드'를 켜면 다시 쓰거나 '수사 보드로 옮기기'로 옮길 수 있어요.`, { permanent: true });
    }, 2500));
  },
  enable() { whenReady(refreshRecordsButton); },
  disable() { whenReady(() => { win?.close(); refreshRecordsButton(); }); }
};
