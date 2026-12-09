import { MODULE_ID } from "../constants.mjs";
import { isEnabled } from "./registry.mjs";
import { esc, formModal } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";

/**
 * 장면 기본값 (GM 전용)
 * 잘 맞춰 둔 장면 하나의 설정(격자·여백·시야·조명·처음 화면 위치 등)을 기본값으로 저장해 두면,
 * 새로 만드는 장면에 자동으로 들어간다. 복사(복제)하거나 묶음에서 가져온 장면은 건드리지 않는다.
 * 여는 곳: 장면 목록 우클릭 메뉴, 기능 관리 > 도구 탭. (플레이어 화면의 도크에는 두지 않는다)
 */
const FEATURE = "scene-defaults";
const SETTING = "sceneDefaults";

export const GROUPS = {
  grid: { label: "격자", hint: "종류·크기·거리 단위·선 모양과 색", keys: ["grid"] },
  frame: { label: "여백·배경색", hint: "장면 둘레 여백과 바깥 배경색", keys: ["padding", "backgroundColor"] },
  vision: { label: "시야·안개", hint: "토큰 시야 사용, 안개(탐험 기록) 설정", keys: ["tokenVision", "fog"] },
  light: { label: "조명·어둠", hint: "어둠 정도, 전역 조명, 환경 색", keys: ["environment", "darkness", "globalLight", "globalLightThreshold"] },
  view: { label: "처음 화면 위치", hint: "장면을 열 때의 시점과 확대 정도", keys: ["initial"] },
  nav: { label: "탐색 바·플레이어 권한", hint: "위쪽 장면 탐색 바에 보일지, 플레이어 기본 권한", keys: ["navigation", "ownership"] },
  audio: { label: "배경음", hint: "장면을 켤 때 틀 재생목록·곡", keys: ["playlist", "playlistSound"] },
  weather: { label: "날씨 효과", hint: "비·눈 같은 날씨", keys: ["weather"] }
};
const DEFAULT_ON = ["grid", "frame", "vision", "light", "view"];

const stored = () => game.settings.get(MODULE_ID, SETTING) ?? {};
const groupsOn = () => stored().groups ?? Object.fromEntries(Object.keys(GROUPS).map(g => [g, DEFAULT_ON.includes(g)]));

/** 장면에서 고른 묶음만 뽑는다 */
function capture(scene, groups) {
  const obj = scene.toObject();
  const data = {};
  for (const [g, def] of Object.entries(GROUPS)) {
    if (!groups[g]) continue;
    for (const k of def.keys) {
      if (!(k in obj)) continue;
      data[k] = k === "ownership" ? { default: obj.ownership?.default ?? 0 } : foundry.utils.deepClone(obj[k]);
    }
  }
  return data;
}

/** 저장된 기본값 중 지금 켜 둔 묶음만 */
function activeData() {
  const s = stored();
  const groups = groupsOn();
  const keys = new Set(Object.entries(GROUPS).filter(([g]) => groups[g]).flatMap(([, d]) => d.keys));
  return Object.fromEntries(Object.entries(s.data ?? {}).filter(([k]) => keys.has(k)));
}

export async function saveFromScene(scene) {
  if (!game.user.isGM || !scene) return;
  const groups = groupsOn();
  await game.settings.set(MODULE_ID, SETTING, { groups, data: capture(scene, groups), from: scene.name, savedAt: Date.now() });
  ui.notifications.info(`'${scene.name}' 장면의 설정을 새 장면 기본값으로 저장했어요.`);
  render();
}

export async function applyToScene(scene) {
  if (!game.user.isGM || !scene) return;
  const data = activeData();
  if (!Object.keys(data).length) return ui.notifications.warn("저장된 기본값이 없어요.");
  const ok = await formModal({ title: "기본값 적용", icon: "fa-solid fa-wand-magic-sparkles", tone: "info", submitLabel: "적용", fields: [],
    intro: `'${scene.name}' 장면에 저장된 기본값(${Object.entries(GROUPS).filter(([g]) => groupsOn()[g]).map(([, d]) => d.label).join(", ")})을 덮어써요.` });
  if (!ok) return;
  await scene.update(foundry.utils.deepClone(data));
  ui.notifications.info(`'${scene.name}'에 기본값을 적용했어요.`);
}

/** 새 장면 만들 때: 만든 사람이 직접 정하지 않은 값만 채운다 */
function onPreCreate(scene, data, options, userId) {
  if (userId !== game.user.id || !isEnabled(FEATURE) || options?.crafterSkipDefaults) return;
  const st = data?._stats ?? {};
  if (st.duplicateSource || st.compendiumSource || data?.flags?.core?.sourceId) return;   // 복제·가져오기는 원래 설정 유지
  const defaults = foundry.utils.flattenObject(activeData());
  if (!Object.keys(defaults).length) return;
  const given = foundry.utils.flattenObject(data ?? {});
  const patch = {};
  for (const [k, v] of Object.entries(defaults)) {
    if (Object.hasOwn(given, k) || Object.keys(given).some(g => g.startsWith(`${k}.`) || k.startsWith(`${g}.`))) continue;
    patch[k] = v;
  }
  if (Object.keys(patch).length) scene.updateSource(foundry.utils.expandObject(patch));
}

/* ───────── 창 ───────── */

let win = null;

export function openSceneDefaults() {
  if (!game.user.isGM) return;
  if (win?.el.isConnected) return render();
  win = floatingWindow({ id: "crafter-scene-defaults", title: "장면 기본값", icon: "fa-solid fa-map", className: "cc-ui crafter-scenedef", w: 400, h: 520,
    onClose: () => { win = null; } });
  win.el.style.height = "auto";
  win.el.style.maxHeight = "86vh";
  win.body.addEventListener("change", async ev => {
    const g = ev.target.dataset.group;
    if (!g) return;
    await game.settings.set(MODULE_ID, SETTING, { ...stored(), groups: { ...groupsOn(), [g]: ev.target.checked } });
  });
  win.body.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-do]");
    if (!b) return;
    if (b.dataset.do === "save") await saveFromScene(globalThis.canvas?.scene ?? game.scenes?.viewed);
    else if (b.dataset.do === "apply") await applyToScene(globalThis.canvas?.scene ?? game.scenes?.viewed);
    else if (b.dataset.do === "clear") { await game.settings.set(MODULE_ID, SETTING, { groups: groupsOn() }); render(); }
  });
  render();
}

function render() {
  if (!win?.el.isConnected) return;
  const s = stored();
  const groups = groupsOn();
  const viewed = globalThis.canvas?.scene ?? game.scenes?.viewed;
  const when = s.savedAt ? new Date(s.savedAt).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }) : "";
  win.body.innerHTML = `<div class="cc-section">
      <p class="cc-hint">잘 맞춰 둔 장면을 열고 <b>지금 장면으로 저장</b>을 누르면, 앞으로 <b>새로 만드는 장면</b>에 아래에서 고른 설정이 자동으로 들어가요. 복제하거나 가져온 장면은 원래 설정을 그대로 둬요.</p>
      <div class="cc-card crafter-scenedef__state">${s.data
        ? `<i class="fa-solid fa-circle-check"></i> <b>${esc(s.from ?? "")}</b>에서 저장함 <small>${esc(when)}</small>`
        : `<i class="fa-regular fa-circle"></i> 아직 저장한 기본값이 없어요`}${isEnabled(FEATURE) ? "" : `<br><small>기능이 꺼져 있어 새 장면에 적용되지 않아요.</small>`}</div>
    </div>
    <div class="cc-section"><h4>새 장면에 넣을 설정</h4>
      ${Object.entries(GROUPS).map(([g, d]) => `<label class="crafter-scenedef__group"><input type="checkbox" data-group="${g}" ${groups[g] ? "checked" : ""}>
        <span><b>${d.label}</b><small>${d.hint}${s.data && !d.keys.some(k => k in s.data) ? " · 저장된 값 없음" : ""}</small></span></label>`).join("")}
    </div>
    <div class="cc-footer">
      ${s.data ? `<button type="button" data-do="clear"><i class="fa-solid fa-trash"></i> 지우기</button>` : ""}
      <button type="button" data-do="apply" ${s.data && viewed ? "" : "disabled"}><i class="fa-solid fa-wand-magic-sparkles"></i> 지금 장면에 적용</button>
      <button type="button" class="is-primary" data-do="save" ${viewed ? "" : "disabled"}><i class="fa-solid fa-floppy-disk"></i> 지금 장면으로 저장</button>
    </div>`;
}

/* ───────── 장면 목록 우클릭 메뉴 ───────── */

function sceneFrom(target) {
  const el = target?.closest?.("[data-entry-id], [data-document-id], [data-scene-id]") ?? target;
  const id = el?.dataset?.entryId ?? el?.dataset?.documentId ?? el?.dataset?.sceneId;
  return game.scenes.get(id);
}

function addContext(_app, options) {
  if (!Array.isArray(options)) return;
  const visible = () => game.user.isGM && isEnabled(FEATURE);
  const entry = (label, icon, fn) => ({
    // v13(name/condition/callback)와 v14(label/visible/onClick)를 함께 지원
    name: label, label, icon: `<i class="${icon}"></i>`,
    condition: visible, visible,
    callback: li => fn(sceneFrom(li?.[0] ?? li)),
    onClick: (event, target) => fn(sceneFrom(target ?? event?.currentTarget))
  });
  options.push(entry("이 장면 설정을 새 장면 기본값으로", "fa-solid fa-floppy-disk", saveFromScene));
  options.push(entry("장면 기본값 적용", "fa-solid fa-wand-magic-sparkles", applyToScene));
}

export const sceneDefaultsFeature = {
  setup() {
    game.settings.register(MODULE_ID, SETTING, { scope: "world", config: false, type: Object, default: {}, onChange: () => render() });
    Hooks.on("preCreateScene", onPreCreate);
    Hooks.on("getSceneContextOptions", addContext);
    Hooks.on("getSceneDirectoryEntryContext", addContext);
    Hooks.on("getSceneNavigationContext", addContext);
    Hooks.on("canvasReady", () => render());
  }
};
