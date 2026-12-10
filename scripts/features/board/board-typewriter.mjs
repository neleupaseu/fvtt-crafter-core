import { esc } from "../../ui/overlay.mjs";
import { registerBoardPart, board, createCard, CORK } from "./board.mjs";
import { FORMS, fieldsFromNote } from "./board-forms.mjs";
import { DESK } from "./board-furniture.mjs";

/**
 * 책상 위 타자기: 인물·세력·사건·물건·장소·보고서 양식으로 서류를 만든다.
 *  - 타자기를 누르면 양식을 골라 빈칸을 채운다. '타자 치기'를 누르면 종이가 타자기에서 올라오고 보드에 붙는다.
 *  - 간단 메모를 타자기에 끌어 놓으면 메모의 제목·내용이 양식에 그대로 들어간 서류로 뽑힌다(원래 메모는 고르면 남긴다).
 *    원래 메모에 걸려 있던 실은 새 서류로 옮겨진다.
 *  - 보드의 서류를 두 번 누르면 같은 창에서 고친다.
 */
export const TYPEWRITER = { x: 340, w: 300, h: 176 };
const twTop = () => DESK.y - TYPEWRITER.h;

const ART = `<svg viewBox="0 0 300 176" class="cb-typewriter__art" aria-hidden="true">
  <ellipse cx="150" cy="172" rx="140" ry="6" style="fill:rgb(0 0 0 / 40%)"/>
  <!-- 종이 받침과 끼워진 종이 -->
  <path d="M86,40 L214,40 L222,58 L78,58 Z" style="fill:color-mix(in srgb, var(--crafter-board-ink) 80%, #555)"/>
  <rect x="104" y="4" width="92" height="44" style="fill:var(--crafter-board-paper)"/>
  <path d="M110,14 h60 M110,22 h72 M110,30 h48" style="stroke:color-mix(in srgb, var(--crafter-board-ink) 55%, transparent);stroke-width:2"/>
  <!-- 롤러(플래튼)와 손잡이 -->
  <rect x="58" y="46" width="184" height="18" rx="9" style="fill:color-mix(in srgb, var(--crafter-board-ink) 92%, #000)"/>
  <rect x="58" y="48" width="184" height="4" rx="2" style="fill:rgb(255 255 255 / 12%)"/>
  <rect x="44" y="47" width="16" height="16" rx="4" style="fill:color-mix(in srgb, var(--crafter-board-metal) 30%, #ccc)"/>
  <rect x="240" y="47" width="16" height="16" rx="4" style="fill:color-mix(in srgb, var(--crafter-board-metal) 30%, #ccc)"/>
  <!-- 줄 바꿈 손잡이 -->
  <path d="M60,52 L30,40 L24,44" style="fill:none;stroke:color-mix(in srgb, var(--crafter-board-metal) 25%, #ddd);stroke-width:4;stroke-linecap:round"/>
  <!-- 몸통 -->
  <path d="M52,64 L248,64 L270,150 Q272,160 262,160 L38,160 Q28,160 30,150 Z" style="fill:color-mix(in srgb, var(--crafter-board-ink) 88%, #000)"/>
  <path d="M52,64 L248,64 L252,78 L48,78 Z" style="fill:rgb(255 255 255 / 10%)"/>
  <path d="M80,72 h140" style="stroke:color-mix(in srgb, var(--crafter-gold) 80%, #000);stroke-width:1.5"/>
  <text x="150" y="92" text-anchor="middle" style="fill:color-mix(in srgb, var(--crafter-gold) 85%, #fff);font:italic 700 11px 'Noto Serif KR', serif;letter-spacing:2px">CRAFTER</text>
  <!-- 글쇠 네 줄 -->
  ${[0, 1, 2, 3].map(r => Array.from({ length: 11 - r }, (_, i) => {
    const cx = 150 + (i - (10 - r) / 2) * 19 + (r % 2) * 4;
    const cy = 106 + r * 14;
    return `<circle cx="${cx}" cy="${cy + 2}" r="6.5" style="fill:rgb(0 0 0 / 50%)"/><circle cx="${cx}" cy="${cy}" r="6.5" style="fill:color-mix(in srgb, var(--crafter-board-metal) 25%, #ccc)"/><circle cx="${cx}" cy="${cy}" r="4.6" style="fill:var(--crafter-board-paper)"/>`;
  }).join("")).join("")}
  <rect x="96" y="160" width="108" height="8" rx="4" style="fill:color-mix(in srgb, var(--crafter-board-metal) 25%, #ccc)"/>
</svg>`;

function render(stage) {
  const box = stage.querySelector(".cb-furniture");
  if (!box || box.querySelector(".cb-typewriter")) return;
  const el = box.ownerDocument.createElement("div");
  el.className = "cb-typewriter";
  el.dataset.typewriter = "1";
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.setAttribute("aria-label", "타자기로 양식 서류 만들기");
  el.style.cssText = `left:${TYPEWRITER.x}px;top:${twTop()}px;width:${TYPEWRITER.w}px;height:${TYPEWRITER.h}px`;
  el.title = "타자기: 양식 서류 만들기 · 메모를 끌어 놓으면 서류로 뽑아요";
  el.innerHTML = `${ART}<span class="cb-typewriter__tag">타자기</span>`;
  box.append(el);
}

function pointerDown(ev) {
  const tw = ev.target.closest(".cb-typewriter");
  if (!tw) return false;
  ev.preventDefault();
  const sx = ev.clientX, sy = ev.clientY;
  const w = board.win();
  const up = e => { w.removeEventListener("pointerup", up); if (Math.hypot(e.clientX - sx, e.clientY - sy) < 6) openTypewriter(); };
  w.addEventListener("pointerup", up);
  return true;
}

function dropTest(p, card) {
  if (card.type !== "note" && card.type !== "doc") return null;
  const top = twTop();
  if (p.x >= TYPEWRITER.x - 20 && p.x <= TYPEWRITER.x + TYPEWRITER.w + 20 && p.y >= top - 90 && p.y <= DESK.y + 20) return { key: "typewriter", returnCard: true };
  return null;
}
function highlight(target) {
  board.root?.querySelector(".cb-typewriter")?.classList.toggle("is-hover", !!target);
}
function drop(target, card) {
  // 카드는 원래 자리로 돌아가고, 타자기 창이 열린다
  board.resetPos(card.id);
  if (card.type === "doc") return openTypewriter({ edit: card });
  openTypewriter({ from: card });
}

/* ───────── 타자기 창 ───────── */

/**
 * opts.from: 서류로 옮길 메모 카드 / opts.edit: 고칠 서류 카드
 */
export function openTypewriter({ from = null, edit = null } = {}) {
  const root = board.root;
  if (!root) return;
  root.querySelector(".cb-modal")?.remove();
  let form = edit?.form ?? (from ? "report" : "person");
  let values = edit ? { ...(edit.fields ?? {}) } : from ? fieldsFromNote(form, from) : {};
  let img = edit?.img ?? "";
  const doc = board.doc();
  const box = doc.createElement("div");
  box.className = "cb-modal cb-typer";
  root.append(box);

  const fieldHTML = () => {
    const f = FORMS[form];
    return `${f.fields.map(([k, label, long]) => `<label class="cb-typer__field ${long ? "is-long" : ""}"><span>${esc(label)}</span>
        ${long ? `<textarea name="${k}" rows="3">${esc(values[k] ?? "")}</textarea>` : `<input type="text" name="${k}" value="${esc(values[k] ?? "")}">`}</label>`).join("")}
      ${f.photo ? `<label class="cb-typer__field is-long"><span>사진</span><div class="cb-filepick"><input type="text" name="__img" value="${esc(img)}" placeholder="그림 주소 (없어도 돼요)">
        <button type="button" data-pick title="파일 고르기"><i class="fa-solid fa-folder-open"></i></button></div></label>` : ""}`;
  };
  const draw = () => {
    box.innerHTML = `<form class="cb-modal__panel cc-ui cb-typer__panel">
      <header><i class="fa-solid fa-keyboard"></i><h3>${edit ? "서류 고치기" : from ? "메모를 서류로 옮기기" : "타자기"}</h3></header>
      <div class="cb-typer__forms" role="tablist">${Object.entries(FORMS).map(([k, f]) =>
        `<button type="button" role="tab" data-form="${k}" class="${k === form ? "is-on" : ""}" aria-selected="${k === form}"><i class="${f.icon}"></i><span>${esc(f.label)}</span></button>`).join("")}</div>
      <div class="cb-typer__sheet">
        <div class="cb-typer__head"><span>${FORMS[form].head}</span><b>${esc(FORMS[form].label)}</b></div>
        <div class="cb-typer__fields">${fieldHTML()}</div>
      </div>
      ${from ? `<label class="cb-typer__keep"><input type="checkbox" name="__keep"> 원래 메모도 보드에 남기기</label>` : ""}
      <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary"><i class="fa-solid fa-keyboard"></i> ${edit ? "고치기" : "타자 치기"}</button></footer>
    </form>`;
    const formEl = box.querySelector("form");
    formEl.querySelectorAll("[data-form]").forEach(b => b.addEventListener("click", () => {
      collect();
      const prevForm = FORMS[form], nextForm = FORMS[b.dataset.form];
      // 양식을 바꿔도 제목·본문은 따라간다
      const title = values[prevForm.title], main = values[prevForm.main];
      form = b.dataset.form;
      if (title && !values[nextForm.title]) values[nextForm.title] = title;
      if (main && !values[nextForm.main]) values[nextForm.main] = main;
      draw();
    }));
    formEl.querySelector("[data-cancel]").addEventListener("click", close);
    formEl.querySelector("[data-pick]")?.addEventListener("click", () => {
      const input = formEl.elements.__img;
      const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      if (FP) new FP({ type: "image", current: input.value, callback: path => { input.value = path; } }).render(true);
    });
    formEl.addEventListener("submit", ev => { ev.preventDefault(); collect(); submit(formEl.elements.__keep?.checked); });
    formEl.querySelector(".cb-typer__fields input, .cb-typer__fields textarea")?.focus();
  };
  const collect = () => {
    const formEl = box.querySelector("form");
    for (const [k] of FORMS[form].fields) if (formEl.elements[k]) values[k] = formEl.elements[k].value;
    if (formEl.elements.__img) img = formEl.elements.__img.value;
  };
  const close = () => box.remove();
  const submit = async keep => {
    const f = FORMS[form];
    const fields = Object.fromEntries(f.fields.map(([k]) => [k, (values[k] ?? "").trim()]).filter(([, v]) => v));
    const title = fields[f.title] || f.label;
    close();
    if (edit) return board.save({ id: edit.id, form, fields, title, img: f.photo ? img : null });
    await typeOut();
    const spot = from ? { x: from.x, y: from.y } : { x: TYPEWRITER.x + 20 + Math.round(Math.random() * 120), y: CORK.y + CORK.h - 420 + Math.round(Math.random() * 60) };
    const card = await createCard({ type: "doc", form, fields, title, img: f.photo ? img : null, ...spot, ...(from?.pin ? { pin: from.pin } : {}) });
    if (from) await moveLinks(from.id, card.id, keep);
  };
  box.addEventListener("pointerdown", ev => { if (ev.target === box) close(); });
  box.addEventListener("keydown", ev => { if (ev.key === "Escape") { ev.stopPropagation(); close(); } });
  draw();
}

/** 메모에 걸린 실을 새 서류로 옮기고, 메모는 (남기지 않으면) 떼어 낸다 */
async function moveLinks(fromId, toId, keep) {
  if (keep) return;
  for (const l of board.items().filter(i => i.kind === "link")) {
    const patch = {};
    if (l.a === fromId) patch.a = toId;
    if (l.b === fromId) patch.b = toId;
    if (Object.keys(patch).length) await board.save({ id: l.id, ...patch });
  }
  await board.remove(fromId);
}

/** 종이가 타자기에서 타닥타닥 올라오는 연출 */
function typeOut() {
  return new Promise(resolve => {
    const stage = board.stage;
    const tw = stage?.querySelector(".cb-typewriter");
    if (!stage || !tw) return resolve();
    tw.classList.add("is-typing");
    const paper = stage.ownerDocument.createElement("div");
    paper.className = "cb-typed";
    paper.style.left = `${TYPEWRITER.x + 104}px`;
    paper.style.top = `${twTop() + 4}px`;
    paper.innerHTML = "<i></i><i></i><i></i><i></i><i></i>";
    stage.append(paper);
    setTimeout(() => { tw.classList.remove("is-typing"); paper.classList.add("is-done"); resolve(); }, 1100);
    setTimeout(() => paper.remove(), 1600);
  });
}

registerBoardPart({
  id: "typewriter",
  render, pointerDown, dropTest, highlight, drop,
  editDoc: card => openTypewriter({ edit: card }),
  activate: t => { if (!t.closest?.(".cb-typewriter")) return false; openTypewriter(); return true; },
  toolbar: () => `<button type="button" data-typewriter><i class="fa-solid fa-keyboard"></i> 서류 (타자기)</button>`,
  onToolbar: b => { if (b.hasAttribute("data-typewriter")) openTypewriter(); },
  cardMenu: c => c.type === "note" ? `<button type="button" data-totype><i class="fa-solid fa-keyboard"></i> 타자기로 서류 만들기</button>` : "",
  onCardMenu: (b, c) => { if (b.hasAttribute("data-totype")) openTypewriter({ from: c }); }
});

