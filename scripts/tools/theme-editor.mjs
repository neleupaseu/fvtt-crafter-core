import { MODULE_ID } from "../constants.mjs";
import {
  TOKENS, FONTS, listThemes, getTheme, themeTokens, applyTheme, resolveThemeId, syncCustomThemes, MY_THEMES, THEMES_CHANGED
} from "../api/themes.mjs";
import { getActiveRuleset } from "../api/rulesets.mjs";
import { getFeatureState, setFeatureOption, isEnabled } from "../features/registry.mjs";
import { registerStore, getItems, upsertItem, removeItem, storeHook, newId } from "../net/world-store.mjs";
import { esc, formModal, confirmBox } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { download } from "./backup.mjs";

/**
 * 테마 편집기: 토큰(색·모서리·그림자·글꼴·크기)을 고치면 화면 전체에 바로 미리 보여 준다.
 * 내 테마로 저장하거나(GM은 월드에 공유), 파일로 내보내고 불러올 수 있다.
 */
const STORE = "themes";

export function initThemeStore() {
  registerStore(STORE);
  Hooks.on(storeHook(STORE), () => syncCustomThemes(getItems(STORE)));
  Hooks.once("ready", () => syncCustomThemes(getItems(STORE)));
}

/** 기능 설정대로 테마를 다시 적용 (미리보기 취소 등) */
export function refreshTheme() {
  const o = getFeatureState("theme")?.options ?? {};
  const id = isEnabled("theme") ? resolveThemeId(o.theme ?? "auto", getActiveRuleset()) : "none";
  applyTheme(id);
  document.documentElement.classList.toggle("crafter-themed", isEnabled("theme") && id !== "none" && o.foundryUI !== false);
}

let win = null;
let draft = null;   // { id?, label, base, vars, owner? }

export function openThemeEditor(themeId) {
  const o = getFeatureState("theme")?.options ?? {};
  const startId = themeId ?? resolveThemeId(o.theme ?? "auto", getActiveRuleset());
  const t = getTheme(startId);
  const own = t?.raw && (t.owner === "mine" || game.user.isGM);
  draft = { id: own ? t.raw.id : null, owner: own ? t.owner : null, label: own ? t.raw.label : `${stripPrefix(t?.label ?? "새 테마")} 수정본`,
    vars: themeTokens(startId === "none" ? "crafter-dark" : startId) };
  if (!win?.el.isConnected) {
    win = floatingWindow({ id: "crafter-theme-editor", title: "테마 편집기", icon: "fa-solid fa-palette", className: "crafter-theme-editor cc-ui",
      w: 720, h: 640, onClose: () => { win = null; refreshTheme(); } });
    win.body.addEventListener("input", onInput);
    win.body.addEventListener("change", onChange);
    win.body.addEventListener("click", onClick);
  }
  render();
  preview();
}

const stripPrefix = s => game.i18n?.localize?.(s)?.replace(/^(🌐|★)\s/, "") ?? s;

function render() {
  const groups = [...new Set(TOKENS.map(t => t.group))];
  const field = t => {
    const v = draft.vars[t.key] ?? "";
    if (t.type === "color") return `<label class="cc-token"><span>${t.label}</span>
      <input type="color" data-t="${t.key}" value="${toHex(v)}"><input type="text" data-t="${t.key}" value="${esc(v)}" class="cc-token__hex"></label>`;
    if (t.type === "font") return `<label class="cc-token cc-token--wide"><span>${t.label}</span><select data-t="${t.key}">
      ${Object.entries(FONTS).map(([k, l]) => `<option value="${esc(k)}" ${k === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
    const unit = t.type === "px" ? "px" : "%";
    const num = parseFloat(v) || 0;
    return `<label class="cc-token cc-token--wide"><span>${t.label}</span>
      <input type="range" min="${t.min}" max="${t.max}" step="1" data-t="${t.key}" data-unit="${unit}" value="${num}"><output>${num}${unit}</output></label>`;
  };
  win.body.innerHTML = `<div class="cc-theme">
    <div class="cc-theme__form">
      <section class="cc-section">
        <label class="cc-row"><span>시작할 테마</span><select data-start>
          ${listThemes().filter(t => t.id !== "none").map(t => `<option value="${t.id}">${esc(game.i18n.localize(t.label))}</option>`).join("")}
        </select></label>
        <label class="cc-row"><span>이름</span><input type="text" data-name value="${esc(draft.label)}"></label>
        ${draft.id ? `<p class="cc-hint"><i class="fa-solid fa-pen"></i> 저장된 ${draft.owner === "shared" ? "공유" : "내"} 테마를 고치는 중이에요.</p>` : `<p class="cc-hint">고치는 즉시 화면 전체에 미리 보여요. 저장하지 않고 닫으면 원래대로 돌아가요.</p>`}
      </section>
      ${savedSection()}
      ${groups.map(g => `<section class="cc-section"><h4>${g}</h4><div class="cc-tokens">${TOKENS.filter(t => t.group === g).map(field).join("")}</div></section>`).join("")}
    </div>
    <aside class="cc-theme__preview" aria-label="미리보기">
      <div class="cc-preview">
        <div class="cc-preview__window"><header><i class="fa-solid fa-book-open"></i> 창 머리줄</header>
          <p>본문 글자예요. <span class="cc-muted">흐린 글자</span></p>
          <div class="cc-preview__badges"><span class="crafter-badge world">월드</span><span class="crafter-badge client">개인</span></div>
          <label class="crafter-switch"><input type="checkbox" checked><span class="crafter-switch__track"></span></label>
          <div class="cc-preview__buttons"><button type="button" class="is-primary">확인</button><button type="button">취소</button></div>
        </div>
        <div class="cc-preview__tiles">
          <div class="crafter-card-tile tone-x"><i class="fa-solid fa-xmark"></i><strong>X카드</strong></div>
          <div class="crafter-card-tile tone-break"><i class="fa-solid fa-mug-hot"></i><strong>쉬는시간</strong></div>
          <div class="crafter-card-tile tone-recap"><i class="fa-solid fa-film"></i><strong>지난 이야기</strong></div>
        </div>
        <div class="crafter-toast tone-away cc-preview__toast"><i class="fa-solid fa-moon"></i><div class="crafter-toast__text"><strong>자리비움 알림</strong><span>토스트 모양</span></div></div>
        <div class="cc-preview__display">지난 이야기</div>
      </div>
    </aside>
  </div>
  <footer class="cc-footer">
    <button type="button" data-import><i class="fa-solid fa-file-import"></i> 불러오기</button>
    <button type="button" data-export><i class="fa-solid fa-file-export"></i> 내보내기</button>
    ${draft.id ? `<button type="button" data-delete><i class="fa-solid fa-trash"></i> 삭제</button>` : ""}
    <span class="cc-spacer"></span>
    <button type="button" data-save><i class="fa-solid fa-floppy-disk"></i> 저장</button>
    <button type="button" class="is-primary" data-apply><i class="fa-solid fa-check"></i> 저장하고 쓰기</button>
  </footer>`;
}

/** 저장해 둔 테마 목록: 고치기·지우기 (내 테마는 본인, 공유 테마는 GM만) */
const savedThemes = () => listThemes().filter(t => t.raw && (t.owner === "mine" || (t.owner === "shared" && game.user.isGM)));
function savedSection() {
  const list = savedThemes();
  if (!list.length) return "";
  return `<section class="cc-section"><h4>저장한 테마</h4><ul class="cc-mythemes">${list.map(t => `<li class="${t.raw.id === draft.id ? "is-on" : ""}">
      <span class="cc-mythemes__name">${esc(t.raw.label || "내 테마")}</span><small>${t.owner === "shared" ? "공유" : "내 테마"}</small>
      <button type="button" data-edit-theme="${esc(t.id)}" title="이 테마 고치기" aria-label="이 테마 고치기"><i class="fa-solid fa-pen"></i></button>
      <button type="button" data-del-theme="${esc(t.id)}" class="is-danger" title="이 테마 지우기 (Shift: 묻지 않고 바로)" aria-label="이 테마 지우기"><i class="fa-solid fa-trash"></i></button></li>`).join("")}</ul></section>`;
}
async function deleteTheme(id, quick = false) {
  const t = getTheme(id);
  if (!t?.raw) return;
  const label = t.raw.label || "내 테마";
  if (!quick && !await confirmBox({ title: "테마 삭제", icon: "fa-solid fa-trash", text: `'${label}' 테마를 지울까요?`, confirmLabel: "지우기", danger: true })) return false;
  if (t.owner === "shared") await removeItem(STORE, id);
  else { const mine = foundry.utils.deepClone(game.settings.get(MODULE_ID, MY_THEMES) ?? {}); delete mine[id]; await game.settings.set(MODULE_ID, MY_THEMES, mine); }
  if (getFeatureState("theme").options.theme === id) await setFeatureOption("theme", "theme", "auto");
  ui.notifications.info(`'${label}' 테마를 지웠어요.`);
  return true;
}

function preview() {
  applyTheme(draft.id ?? "crafter-dark", { tokens: draft.vars });
  document.documentElement.classList.toggle("crafter-themed", isEnabled("theme") && getFeatureState("theme")?.options.foundryUI !== false);
}

function onInput(ev) {
  const t = ev.target;
  if (t.dataset.name != null) { draft.label = t.value; return; }
  const key = t.dataset.t;
  if (!key) return;
  let v = t.value;
  if (t.dataset.unit) { v = `${t.value}${t.dataset.unit}`; t.parentElement.querySelector("output").value = v; }
  draft.vars[key] = v;
  // 색은 색상칸과 글자칸을 맞춰 둔다
  win.body.querySelectorAll(`[data-t="${key}"]`).forEach(other => {
    if (other === t) return;
    if (other.type === "color") other.value = toHex(v);
    else if (other.type === "text") other.value = v;
  });
  preview();
}

function onChange(ev) {
  if (ev.target.dataset.start != null) {
    const id = ev.target.value;
    draft.vars = themeTokens(id);
    render();
    win.body.querySelector("[data-start]").value = id;
    preview();
  }
}

async function onClick(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  if (b.dataset.save != null) await save(false);
  else if (b.dataset.apply != null) await save(true);
  else if (b.dataset.export != null) download({ kind: "crafter-theme", version: game.modules.get(MODULE_ID)?.version, theme: { label: draft.label, vars: draft.vars } }, `crafter-테마-${draft.label}.json`);
  else if (b.dataset.import != null) importTheme();
  else if (b.dataset.delete != null) { if (await deleteTheme(draft.id, ev.shiftKey)) win?.close(); }
  else if (b.dataset.editTheme) openThemeEditor(b.dataset.editTheme);
  else if (b.dataset.delTheme) {
    const id = b.dataset.delTheme;
    if (!await deleteTheme(id, ev.shiftKey)) return;
    if (draft.id === id) { draft.id = null; draft.owner = null; }
    // 목록이 바뀌는 것을 잠깐 기다렸다 다시 그린다
    setTimeout(() => { if (win?.el.isConnected) render(); }, 150);
  }
}

async function save(use) {
  let shared = draft.owner === "shared";
  if (!draft.id && game.user.isGM) {
    const res = await formModal({ title: "테마 저장", icon: "fa-solid fa-palette", submitLabel: "저장",
      intro: `'${draft.label}' 테마를 저장해요.`,
      fields: [{ name: "shared", type: "checkbox", label: "플레이어에게 공유 (모두의 테마 목록에 떠요)", checked: true }] });
    if (!res) return;
    shared = res.shared;
  }
  const id = draft.id ?? `${shared ? "shared" : "mine"}-${newId()}`;
  const item = { id, label: draft.label || "내 테마", vars: { ...draft.vars }, by: game.user.name, savedAt: Date.now() };
  if (shared) await upsertItem(STORE, item);
  else { const mine = foundry.utils.deepClone(game.settings.get(MODULE_ID, MY_THEMES) ?? {}); mine[id] = item; await game.settings.set(MODULE_ID, MY_THEMES, mine); }
  draft.id = id; draft.owner = shared ? "shared" : "mine";
  if (use) await setFeatureOption("theme", "theme", id);
  ui.notifications.info(`'${item.label}' 테마를 저장했어요.${use ? " 지금 적용 중이에요." : ""}`);
  render();
}

function importTheme() {
  const pick = document.createElement("input");
  pick.type = "file"; pick.accept = ".json,application/json";
  pick.addEventListener("change", async () => {
    try {
      const json = JSON.parse(await pick.files[0].text());
      if (json.kind !== "crafter-theme" || !json.theme?.vars) throw new Error("테마 파일이 아니에요.");
      draft = { id: null, owner: null, label: json.theme.label ?? "불러온 테마", vars: { ...themeTokens("crafter-dark"), ...json.theme.vars } };
      render();
      preview();
      ui.notifications.info("불러왔어요. 마음에 들면 저장을 눌러 주세요.");
    } catch (err) { ui.notifications.error(err.message ?? "불러오지 못했어요."); }
  });
  pick.click();
}

/** #abc, rgb() 등 아무 색이나 color 입력칸용 #rrggbb로 */
function toHex(v) {
  const s = String(v ?? "").trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${[...s.slice(1)].map(c => c + c).join("")}`.toLowerCase();
  const m = s.match(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (m) return `#${m.slice(1, 4).map(n => Number(n).toString(16).padStart(2, "0")).join("")}`;
  return "#000000";
}

Hooks.on(THEMES_CHANGED, () => { if (!win) refreshTheme(); });
