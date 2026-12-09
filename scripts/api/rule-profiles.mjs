import { MODULE_ID } from "../constants.mjs";
import { getActiveRuleset } from "./rulesets.mjs";

/**
 * 룰 프로필: 룰마다 달라지는 '판정 기준'과 '보상'을 한곳에 모은다.
 * - 주사위 통계: 주사위별 좋은 방향(높을수록/낮을수록)과 결과 구간(대성공, 대실패 등)
 * - 지난 이야기 보상: 아이콘, 이름, 개수, 설명
 * 우선순위: GM이 직접 고친 프로필 > GM이 고른 프로필 > 룰셋이 준 프로필 > 시스템에 맞는 기본 프로필 > 범용
 *
 * @typedef {object} DiceRule
 * @property {number} faces           주사위 면수 (예: 100)
 * @property {string} [label]         표시 이름 (예: "판정")
 * @property {"high"|"low"} dir       높을수록 좋은지, 낮을수록 좋은지
 * @property {{label:string,min:number,max:number,tone:"good"|"bad"|"info"}[]} outcomes 결과 구간
 *
 * @typedef {object} RuleProfile
 * @property {string} id
 * @property {string} label
 * @property {string} [description]
 * @property {"high"|"low"} [defaultDir]  규칙이 없는 주사위의 방향
 * @property {DiceRule[]} dice
 * @property {{icon:string,label:string,amount:number,note?:string}} reward
 */
const SETTING = "ruleProfile";
export const PROFILE_CHANGED = "crafterCore.ruleProfileChanged";

const profiles = new Map();

export function registerRuleProfile(p) {
  if (!p?.id) throw new Error("crafter-core | registerRuleProfile: id가 필요합니다.");
  profiles.set(p.id, normalize(p));
}
export const listRuleProfiles = () => [...profiles.values()];

/* 기본 제공: 수치는 각 룰의 '굴린 값'만으로 판단할 수 있는 것만 넣는다. 기능치 비교가 필요한 판정은 룰 모듈 몫 */
registerRuleProfile({
  id: "generic", label: "범용 (높을수록 좋음)", description: "최대값을 대성공, 1을 대실패로 셉니다.",
  defaultDir: "high", dice: [],
  reward: { icon: "🎲", label: "보너스 주사위", amount: 1, note: "다음 판정에 주사위 하나를 더 굴려요." }
});
registerRuleProfile({
  id: "coc7", label: "크툴루의 부름 7판", description: "d100은 낮을수록 좋습니다. 01은 대성공, 96~100은 대실패 구간(기능치 50 미만 기준)으로 셉니다.",
  systems: ["CoC7"], defaultDir: "high",
  dice: [{ faces: 100, label: "판정 (d100)", dir: "low", outcomes: [
    { label: "대성공", min: 1, max: 1, tone: "good" },
    { label: "대실패", min: 96, max: 100, tone: "bad" }] }],
  // 채팅 팔레트: 목표값 이하 성공일 때 더 좋은 등급 (목표값 ÷ div 이하)
  levels: [{ label: "극단적 성공", div: 5 }, { label: "어려운 성공", div: 2 }],
  reward: { icon: "🎲", label: "보너스 주사위", amount: 1, note: "다음 판정 하나에 보너스 주사위 1개를 받아요." }
});
registerRuleProfile({
  id: "dnd5e", label: "D&D 5판", description: "d20 20은 치명타, 1은 자동 실패로 셉니다.",
  systems: ["dnd5e"], defaultDir: "high",
  dice: [{ faces: 20, label: "d20", dir: "high", outcomes: [
    { label: "치명타", min: 20, max: 20, tone: "good" },
    { label: "자동 실패", min: 1, max: 1, tone: "bad" }] }],
  reward: { icon: "✨", label: "영감", amount: 1, note: "판정 하나를 이점으로 굴려요." }
});

function normalize(p) {
  return {
    description: "", defaultDir: "high", systems: [], ...p,
    dice: (p.dice ?? []).map(d => ({ label: `d${d.faces}`, dir: "high", outcomes: [], ...d, faces: Number(d.faces) })),
    reward: { icon: "🎲", label: "어드밴티지", amount: 1, note: "", ...(p.reward ?? {}) }
  };
}

export function registerRuleProfileSettings() {
  game.settings.register(MODULE_ID, SETTING, {
    scope: "world", config: false, type: Object, default: { base: "auto", custom: null },
    onChange: () => Hooks.callAll(PROFILE_CHANGED)
  });
}

const stored = () => { try { return game.settings.get(MODULE_ID, SETTING) ?? {}; } catch { return {}; } };

/** '자동'일 때 고를 프로필: 룰셋 profile → 시스템이 맞는 기본 프로필 → 범용 */
export function autoProfile() {
  const rs = getActiveRuleset();
  if (rs?.profile) return normalize({ id: `ruleset:${rs.id}`, label: `${rs.label ?? rs.id} (룰 모듈)`, ...rs.profile });
  const sys = game.system?.id;
  return listRuleProfiles().find(p => p.systems?.includes(sys)) ?? profiles.get("generic");
}

export function baseProfile() {
  const { base = "auto" } = stored();
  return base === "auto" ? autoProfile() : profiles.get(base) ?? autoProfile();
}

/** 지금 쓰는 프로필 */
export function getRuleProfile() {
  const { custom } = stored();
  return custom ? normalize({ ...custom, id: "custom", label: custom.label || "직접 설정" }) : baseProfile();
}

export async function setRuleProfile({ base, custom }) {
  const cur = stored();
  await game.settings.set(MODULE_ID, SETTING, { base: base ?? cur.base ?? "auto", custom: custom === undefined ? cur.custom ?? null : custom });
}

/** 면수에 맞는 판정 규칙. 없으면 프로필 기본 방향 + 최대/1 */
export function diceRuleFor(faces, profile = getRuleProfile()) {
  const r = profile.dice.find(d => d.faces === Number(faces));
  if (r) return r;
  const dir = profile.defaultDir ?? "high";
  const best = dir === "high" ? faces : 1, worst = dir === "high" ? 1 : faces;
  return { faces, label: `d${faces}`, dir, outcomes: [
    { label: dir === "high" ? "최대" : "1", min: best, max: best, tone: "good" },
    { label: dir === "high" ? "1" : "최대", min: worst, max: worst, tone: "bad" }], generic: true };
}

export function exportProfileData(p = getRuleProfile()) {
  const { id, systems, ...rest } = p;
  return { kind: "crafter-rule-profile", version: game.modules.get(MODULE_ID)?.version, profile: rest };
}
