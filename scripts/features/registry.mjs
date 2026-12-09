import { MODULE_ID } from "../constants.mjs";

/**
 * 기능(Feature) 등록소.
 * Crafter Core의 모든 기능은 여기 등록되고, 기능 관리 창에서 설명을 보고 켜고 끌 수 있다.
 * 룰 모듈도 api.registerFeature()로 자기 기능을 추가하면 같은 창에 나타난다.
 *
 * @typedef {object} FeatureOption
 * @property {string} key
 * @property {string} label
 * @property {"boolean"|"select"|"number"|"color"|"string"} type
 * @property {*}      default
 * @property {string} [hint]
 * @property {Record<string,string>|(() => Record<string,string>)} [choices]  select 전용
 * @property {number} [min] @property {number} [max] @property {number} [step]  number 전용
 *
 * @typedef {object} FeatureDefinition
 * @property {string}  id
 * @property {string}  category      분류 id (CATEGORIES 또는 registerCategory로 추가)
 * @property {string}  title         기능 이름
 * @property {string}  description   무엇을 하는지 한두 문장
 * @property {"client"|"world"} [scope="client"]  client: 각자 설정, world: GM이 모두에게 적용
 * @property {boolean} [default=false]
 * @property {FeatureOption[]} [options]
 * @property {string}  [source]      출처/참고 (예: "Minimal UI(MIT) 아이디어 참고")
 * @property {string}  [module]      기능을 제공한 모듈 id (기본: crafter-core)
 * @property {(ctx: FeatureContext) => void} [setup]    한 번만 실행 (훅 등록 등). 켜짐 여부와 무관
 * @property {(ctx: FeatureContext) => void} [enable]   켜질 때
 * @property {(ctx: FeatureContext) => void} [disable]  꺼질 때
 * @property {(ctx: FeatureContext) => void} [update]   켜진 상태에서 옵션이 바뀔 때 (없으면 disable→enable)
 *
 * @typedef {object} FeatureContext
 * @property {Record<string,*>} options  현재 옵션 값
 * @property {HTMLElement} root          document.documentElement
 * @property {boolean} enabled
 */

const STATE_KEYS = { client: "featuresClient", world: "featuresWorld" };
const CLIENT_DEFAULTS = "clientDefaults";   // GM이 정한 '개인 설정' 기본값 (플레이어가 직접 바꾸기 전까지 적용)
const errors = new Map();                  // id → 마지막 오류 메시지

const categories = new Map();
const features = new Map();
const active = new Map();   // id → 마지막으로 적용된 옵션 JSON (켜져 있을 때만)
let ready = false;

export function registerCategory(id, label, order = 100) {
  categories.set(id, { id, label, order });
}

export function registerFeature(def) {
  if (!def?.id) throw new Error("crafter-core | registerFeature: id가 필요합니다.");
  const feature = Object.freeze({
    scope: "client", default: false, options: [], module: MODULE_ID, category: "etc", ...def
  });
  features.set(feature.id, feature);
  if (ready) {
    feature.setup?.(makeContext(feature));
    reconcile();
  }
  return feature;
}

export function getFeature(id) { return features.get(id); }
export function listFeatures() { return [...features.values()]; }
export function listCategories() {
  return [...categories.values()].sort((a, b) => a.order - b.order);
}

/** 상태 저장용 설정 2개 (init에서 호출) */
export function registerFeatureSettings() {
  for (const [scope, key] of Object.entries(STATE_KEYS)) {
    game.settings.register(MODULE_ID, key, {
      scope, config: false, type: Object, default: {},
      onChange: () => { if (ready) reconcile(); }
    });
  }
  game.settings.register(MODULE_ID, CLIENT_DEFAULTS, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => { if (ready) reconcile(); }
  });
}

/** GM: 지금 내 개인 설정을 플레이어 기본값으로 (null이면 초기화) */
export async function publishClientDefaults(clear = false) {
  if (!game.user.isGM) return;
  return game.settings.set(MODULE_ID, CLIENT_DEFAULTS, clear ? {} : readState("client"));
}
export function hasClientDefaults() {
  return Object.keys(game.settings.get(MODULE_ID, CLIENT_DEFAULTS) ?? {}).length > 0;
}
export const getFeatureErrors = () => new Map(errors);
export const isActive = id => active.has(id);

/** 프리셋: 내가 바꿀 수 있는 기능들에 한꺼번에 적용 */
export async function applyPreset(preset) {
  const next = { client: readState("client"), world: readState("world") };
  for (const f of features.values()) {
    if (!canEdit(f)) continue;
    const st = next[f.scope];
    if (preset === "default") { delete st[f.id]; continue; }
    const base = getFeatureState(f.id);
    const opts = { ...base.options };
    let enabled = preset === "all" ? true : f.default;
    if (preset === "light") {
      if (f.id === "reduce-motion") enabled = true;
      if (f.id === "theme") opts.glass = false;
      if (f.id === "korean-font") enabled = true;
    }
    if (f.id === "theme") opts.glass = preset === "all" ? base.options.glass : false;
    st[f.id] = { enabled, options: opts };
  }
  await game.settings.set(MODULE_ID, STATE_KEYS.client, next.client);
  if (game.user.isGM) await game.settings.set(MODULE_ID, STATE_KEYS.world, next.world);
}

function readState(scope) {
  return foundry.utils.deepClone(game.settings.get(MODULE_ID, STATE_KEYS[scope]) ?? {});
}

/** 기능의 현재 켜짐 여부와 옵션 (기본값과 합쳐서) */
export function getFeatureState(id) {
  const f = features.get(id);
  if (!f) return null;
  const own = readState(f.scope)[id];
  const gmDefault = f.scope === "client" ? game.settings.get(MODULE_ID, CLIENT_DEFAULTS)?.[id] : null;
  const saved = own ?? gmDefault ?? {};
  const options = {};
  for (const opt of f.options) options[opt.key] = saved.options?.[opt.key] ?? opt.default;
  return { enabled: saved.enabled ?? f.default, options };
}

export function isEnabled(id) { return !!getFeatureState(id)?.enabled; }

export function canEdit(feature) {
  return feature.scope === "client" || game.user.isGM;
}

export async function setFeatureEnabled(id, enabled) {
  return patchState(id, { enabled });
}

export async function setFeatureOption(id, key, value) {
  const cur = getFeatureState(id);
  return patchState(id, { options: { ...cur.options, [key]: value } });
}

export async function resetFeature(id) {
  const f = features.get(id);
  const state = readState(f.scope);
  delete state[id];
  return game.settings.set(MODULE_ID, STATE_KEYS[f.scope], state);
}

async function patchState(id, patch) {
  const f = features.get(id);
  if (!f) throw new Error(`crafter-core | 알 수 없는 기능: ${id}`);
  if (!canEdit(f)) {
    ui.notifications.warn("CRAFTER.Features.GMOnly", { localize: true });
    return;
  }
  const state = readState(f.scope);
  state[id] = { ...(state[id] ?? {}), ...patch };
  return game.settings.set(MODULE_ID, STATE_KEYS[f.scope], state);
}

function makeContext(feature) {
  const st = getFeatureState(feature.id);
  return { options: st.options, enabled: st.enabled, root: document.documentElement };
}

/** 저장된 상태와 실제 적용 상태를 맞춘다. force=true면 켜진 기능을 모두 다시 적용한다. */
export function reconcile({ force = false } = {}) {
  if (force) active.forEach((_, id) => active.set(id, null));
  for (const f of features.values()) {
    const ctx = makeContext(f);
    const optsKey = JSON.stringify(ctx.options);
    const wasOn = active.has(f.id);
    try {
      if (ctx.enabled && !wasOn) {
        f.enable?.(ctx);
        active.set(f.id, optsKey);
      } else if (!ctx.enabled && wasOn) {
        f.disable?.(ctx);
        active.delete(f.id);
      } else if (ctx.enabled && active.get(f.id) !== optsKey) {
        if (f.update) f.update(ctx);
        else { f.disable?.(ctx); f.enable?.(ctx); }
        active.set(f.id, optsKey);
      }
      errors.delete(f.id);
    } catch (err) {
      errors.set(f.id, err?.message ?? String(err));
      console.error(`crafter-core | 기능 "${f.id}" 적용 실패`, err);
    }
  }
  Hooks.callAll("crafterCore.featuresChanged");
}

/** setup 단계에서 한 번: 각 기능의 setup 실행 후 상태 적용 */
export function activateFeatures() {
  for (const f of features.values()) {
    try { f.setup?.(makeContext(f)); }
    catch (err) { errors.set(f.id, `setup: ${err?.message ?? err}`); console.error(`crafter-core | 기능 "${f.id}" setup 실패`, err); }
  }
  ready = true;
  reconcile();
}

/** CSS 클래스 하나를 켜고 끄는 기능을 만드는 도우미. vars: 옵션 key → CSS 변수 이름 */
export function cssFeature(cssClass, vars = {}) {
  const applyVars = ({ root, options }) => {
    for (const [key, cssVar] of Object.entries(vars)) {
      const v = options[key];
      root.style.setProperty(cssVar, typeof v === "number" && cssVar.endsWith("-px") ? `${v}px` : String(v));
    }
  };
  return {
    enable(ctx) { ctx.root.classList.add(cssClass); applyVars(ctx); },
    update(ctx) { applyVars(ctx); },
    disable(ctx) {
      ctx.root.classList.remove(cssClass);
      for (const cssVar of Object.values(vars)) ctx.root.style.removeProperty(cssVar);
    }
  };
}
