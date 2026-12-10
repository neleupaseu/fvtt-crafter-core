import { registerBoardPart, board, casesOf } from "./board.mjs";
import { newId } from "../../net/world-store.mjs";
import { esc } from "../../ui/overlay.mjs";

/**
 * 사건별 보드 (GM): 카드·실·그림·도장은 사건마다 따로 두고, 방(가구·소품·서랍 이름표)은 함께 쓴다.
 *  - GM이 '사건' 메뉴에서 고르면 모두의 보드가 그 사건으로 바뀐다. 이름판도 사건마다 기억한다.
 *  - 내보내기: 지금 사건만(JSON) 또는 보드 전체 백업. 가져오기: 사건 파일은 새 사건으로, 백업은 보드 전체를 바꾼다.
 */

const SCOPED = new Set(["card", "link", "stroke", "stamp"]);
const cfg = () => board.raw().find(i => i.id === "board-config") ?? {};
const saveCfg = patch => board.save({ id: "board-config", kind: "config", ...cfg(), ...patch });
const itemsOf = caseId => board.raw().filter(i => SCOPED.has(i.kind) && (i.case ?? "main") === caseId);

function switchCase(to) {
  const c = cfg(), list = casesOf(c).map(k => ({ ...k }));
  const cur = c.activeCase ?? "main";
  if (to === cur) return;
  const old = list.find(k => k.id === cur);
  if (old) old.title = c.title ?? "";
  const next = list.find(k => k.id === to);
  board.clearSelection();
  return saveCfg({ cases: list, activeCase: to, title: next?.title ?? next?.name ?? "" });
}

async function newCase() {
  const v = await board.modal({ title: "새 보드", icon: "fa-solid fa-folder-plus", submit: "만들기",
    fields: [{ name: "name", label: "보드 이름 (이름판에도 달려요)", value: "" }] });
  if (!v?.name?.trim()) return;
  const c = cfg(), list = casesOf(c).map(k => ({ ...k }));
  const cur = list.find(k => k.id === (c.activeCase ?? "main"));
  if (cur) cur.title = c.title ?? "";
  const id = newId();
  list.push({ id, name: v.name.trim().slice(0, 40), title: v.name.trim().slice(0, 40) });
  board.clearSelection();
  return saveCfg({ cases: list, activeCase: id, title: v.name.trim().slice(0, 40) });
}

async function renameCase(id) {
  const c = cfg(), list = casesOf(c).map(k => ({ ...k }));
  const k = list.find(x => x.id === id);
  const v = await board.modal({ title: "보드 이름 바꾸기", icon: "fa-solid fa-pen", fields: [{ name: "name", label: "보드 이름", value: k?.name ?? "" }] });
  if (!v?.name?.trim() || !k) return;
  k.name = v.name.trim().slice(0, 40);
  return saveCfg({ cases: list });
}

async function deleteCase(id) {
  const c = cfg(), list = casesOf(c);
  const k = list.find(x => x.id === id);
  if (!k || id === (c.activeCase ?? "main")) return;
  const items = itemsOf(id);
  const ok = await board.modal({ title: "보드 지우기", icon: "fa-solid fa-trash", submit: "지우기",
    extra: `<p class="cb-modal__hint">'${esc(k.name)}' 보드를 지울까요? 카드 ${items.filter(i => i.kind === "card").length}장과 실·그림이 함께 지워져요. 카드는 7일 동안 휴지통에 남지만, 휴지통은 지금 보드 것만 보여 주니 먼저 내보내기를 해 두면 안전해요.</p>` });
  if (!ok) return;
  await board.batch(items.map(i => ({ op: "remove", id: i.id })));
  return saveCfg({ cases: list.filter(x => x.id !== id) });
}

/* ───────── 내보내기·가져오기 ───────── */

function download(data, name) {
  const text = JSON.stringify(data, null, 1);
  const save = foundry.utils?.saveDataToFile ?? globalThis.saveDataToFile;
  if (save) return save(text, "application/json", name);
  const a = board.doc().createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const stampName = () => new Date().toISOString().slice(0, 10);
const safe = s => String(s || "board").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);

function exportCase() {
  const c = cfg(), id = c.activeCase ?? "main";
  const k = casesOf(c).find(x => x.id === id);
  download({ format: "crafter-board", scope: "case", version: 1, name: k?.name ?? "보드", title: c.title ?? "", items: itemsOf(id) },
    `board-${safe(k?.name)}-${stampName()}.json`);
}
function exportAll() {
  download({ format: "crafter-board", scope: "all", version: 1, items: board.raw() }, `board-backup-${stampName()}.json`);
}

function pickFile() {
  return new Promise(resolve => {
    const input = board.doc().createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try { resolve(JSON.parse(await f.text())); } catch { ui.notifications.error("JSON 파일을 읽지 못했어요."); resolve(null); }
    });
    input.click();
  });
}

/** 사건 파일 → 새 사건. id를 새로 붙이고, 실 끝과 도장의 카드 참조도 함께 바꾼다 */
function remap(items, caseId) {
  const map = new Map(items.map(i => [i.id, newId()]));
  const end = e => {
    if (typeof e !== "string") return e;
    if (!e.startsWith("L:")) return map.get(e) ?? e;
    const [, l, t] = e.split(":");
    return `L:${map.get(l) ?? l}:${t}`;
  };
  return items.map(i => ({
    ...i, id: map.get(i.id), case: caseId,
    ...(i.kind === "link" ? { a: end(i.a), b: end(i.b) } : {}),
    ...(i.card ? { card: map.get(i.card) ?? i.card } : {}),
    ...(i.in && !String(i.in).startsWith("cab-") && i.in !== "desk" ? { in: null } : {})
  }));
}

async function importFile() {
  const data = await pickFile();
  if (!data) return;
  if (data.format !== "crafter-board" || !Array.isArray(data.items)) return ui.notifications.error("수사 보드에서 내보낸 파일이 아니에요.");
  if (data.scope === "all") {
    const ok = await board.modal({ title: "보드 전체 바꾸기", icon: "fa-solid fa-file-import", submit: "바꾸기",
      extra: `<p class="cb-modal__hint">백업 파일로 보드 전체(모든 보드와 방)를 바꿀까요? 지금 보드는 사라져요. 먼저 '보드 전체 백업'을 받아 두세요.</p>` });
    if (!ok) return;
    const keep = new Set(data.items.map(i => i.id));
    await board.batch([
      ...board.raw().filter(i => !keep.has(i.id)).map(i => ({ op: "remove", id: i.id })),
      ...data.items.filter(i => i?.id).map(i => ({ op: "put", item: i }))
    ]);
    board.clearSelection();
    return ui.notifications.info(`보드를 백업으로 바꿨어요 (${data.items.length}개).`);
  }
  const c = cfg(), list = casesOf(c).map(k => ({ ...k }));
  const cur = list.find(k => k.id === (c.activeCase ?? "main"));
  if (cur) cur.title = c.title ?? "";
  const id = newId();
  const name = String(data.name || "가져온 보드").slice(0, 40);
  const items = remap(data.items.filter(i => i?.id && SCOPED.has(i.kind)), id);
  await board.batch(items.map(i => ({ op: "put", item: i })));
  list.push({ id, name, title: data.title ?? name });
  await saveCfg({ cases: list, activeCase: id, title: data.title ?? name });
  ui.notifications.info(`'${name}' 보드를 가져왔어요 (카드 ${items.filter(i => i.kind === "card").length}장).`);
}

/* ───────── 메뉴 ───────── */

function casesMenu(b) {
  const r = b.getBoundingClientRect();
  const c = cfg(), cur = c.activeCase ?? "main";
  const count = id => itemsOf(id).filter(i => i.kind === "card").length;
  const gm = game.user.isGM;
  const { m, close } = board.menu(`<div class="crafter-note-menu__label">보드 고르기 · 모두의 화면이 바뀌어요</div>
    ${casesOf(c).map(k => `<div class="cb-menu__case ${k.id === cur ? "is-on" : ""}">
      <button type="button" data-case="${k.id}"><i class="fa-solid ${k.id === cur ? "fa-folder-open" : "fa-folder"}"></i> ${esc(k.name)} <small>${count(k.id)}장</small></button>
      ${gm ? `<button type="button" data-case-rename="${k.id}" title="이름 바꾸기" aria-label="이름 바꾸기"><i class="fa-solid fa-pen"></i></button>
      ${k.id !== cur ? `<button type="button" data-case-del="${k.id}" title="보드 지우기" aria-label="보드 지우기"><i class="fa-solid fa-trash"></i></button>` : ""}` : ""}
    </div>`).join("")}
    <button type="button" data-case-new><i class="fa-solid fa-folder-plus"></i> 새 보드</button>
    ${gm ? `<div class="crafter-note-menu__label">플레이어 권한</div>
    <button type="button" data-case-players class="${c.casesPlayers ? "is-on" : ""}"><i class="fa-solid ${c.casesPlayers ? "fa-toggle-on" : "fa-toggle-off"}"></i> 플레이어도 보드 고르기·추가 ${c.casesPlayers ? "허용 중" : "허용"}</button>
    <div class="crafter-note-menu__label">파일</div>
    <button type="button" data-export="case"><i class="fa-solid fa-file-export"></i> 현재 보드 내보내기</button>
    <button type="button" data-export="all"><i class="fa-solid fa-box-archive"></i> 보드 전체 백업</button>
    <button type="button" data-import><i class="fa-solid fa-file-import"></i> 가져오기</button>` : ""}`, r.left, r.bottom + 6);
  m.addEventListener("click", ev => {
    const t = ev.target.closest("button");
    if (!t) return;
    close();
    if (t.dataset.case) switchCase(t.dataset.case);
    else if (t.dataset.caseRename) renameCase(t.dataset.caseRename);
    else if (t.dataset.caseDel) deleteCase(t.dataset.caseDel);
    else if (t.hasAttribute("data-case-new")) newCase();
    else if (t.hasAttribute("data-case-players")) { saveCfg({ casesPlayers: !c.casesPlayers }); ui.notifications.info(c.casesPlayers ? "이제 GM만 보드를 고르고 추가할 수 있어요." : "이제 플레이어도 보드를 고르고 새 보드를 추가할 수 있어요."); }
    else if (t.dataset.export === "case") exportCase();
    else if (t.dataset.export === "all") exportAll();
    else if (t.hasAttribute("data-import")) importFile();
  });
}

registerBoardPart({
  id: "cases",
  toolbar: () => game.user.isGM || cfg().casesPlayers ? `<button type="button" data-cases><i class="fa-solid fa-folder-tree"></i> 보드</button>` : "",
  onToolbar: b => { if (b.hasAttribute("data-cases")) casesMenu(b); }
});

