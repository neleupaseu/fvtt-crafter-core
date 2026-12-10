import { MODULE_ID } from "../constants.mjs";
import { listRulesets, getActiveRuleset } from "../api/rulesets.mjs";
import { esc } from "../ui/overlay.mjs";

/**
 * 데이터 백업: 항목(섹션)별로 골라 JSON 한 파일로 저장하고, 불러올 때도 항목별로 골라 되살린다.
 * 파일 안에 각 항목의 설명이 같이 들어가 있어 나중에 열어 봐도 무엇인지 알 수 있다.
 * 룰 모듈은 registerBackupSection으로 자기 데이터를 끼워 넣거나, 룰셋 정의의 settings/backup으로 자동 포함된다.
 */
const sections = new Map();

const read = (k, ns = MODULE_ID) => { try { return game.settings.get(ns, k); } catch { return undefined; } };
const write = (k, v, ns = MODULE_ID) => game.settings.set(ns, k, v);
const countOf = v => Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : v == null ? 0 : 1;

/**
 * @param {object} def
 * @param {string} def.id
 * @param {string} def.label        표시 이름
 * @param {string} def.description  무엇이 들어가는지
 * @param {"world"|"client"} [def.scope="world"]  world는 GM만 저장·복원
 * @param {() => any} def.get
 * @param {(data:any) => Promise|void} def.set
 * @param {(data:any) => string} [def.count]  "12개 항목" 같은 요약
 */
export function registerBackupSection(def) {
  sections.set(def.id, { scope: "world", count: d => `${countOf(d)}개`, ...def });
}

const settingSection = (id, label, description, keys, scope = "world", count) => registerBackupSection({
  id, label, description, scope,
  get: () => Object.fromEntries(keys.map(k => [k, read(k)]).filter(([, v]) => v !== undefined)),
  set: async data => { for (const k of keys) if (data?.[k] !== undefined) await write(k, data[k]); },
  count: count ?? (d => `${keys.reduce((a, k) => a + countOf(d?.[k]), 0)}개`)
});

/* 코어 기본 항목 */
settingSection("wiki", "위키", "인물·장소·용어 항목 전체 (요약, 본문, 별칭, 공개 여부)", ["store.wiki"]);
settingSection("clues", "단서 보드", "단서·미해결 질문·해결됨 카드와 위치, GM 전용 표시", ["store.clues"]);
settingSection("board", "수사 보드", "모든 사건의 카드·실·그림·도장, 방 꾸미기, 휴지통 (숨긴 카드의 내용은 'Crafter 수사 보드 비밀' 저널에 따로 있어요)",
  ["store.board", "store.board.cards", "store.board.links", "store.board.ink", "store.board.trash"]);
settingSection("sceneDefaults", "장면 기본값", "새 장면에 자동으로 넣을 격자·시야·조명 등 설정", ["sceneDefaults"], "world", d => d?.sceneDefaults?.from ? `'${d.sceneDefaults.from}' 기준` : "없음");
settingSection("tags", "플레이어 태그", "핸드아웃 공개에 쓰는 태그 묶음", ["playerTags"]);
settingSection("ruleProfile", "룰 프로필", "주사위 판정 기준(대성공·대실패 구간 등)과 지난 이야기 보상 설정", ["ruleProfile"], "world", d => d?.ruleProfile?.custom ? "직접 설정" : "기본");
settingSection("themes", "공유 테마", "GM이 저장해 공유한 테마", ["store.themes"]);
settingSection("myThemes", "내 테마", "내가 만든 테마", ["myThemes"], "client");
settingSection("presets", "공유 프리셋", "GM이 저장해 플레이어에게 공유한 기능 프리셋", ["store.presets"]);
settingSection("worldFeatures", "월드 기능 설정", "모두에게 적용되는 기능의 켜짐/꺼짐·옵션, 플레이어 기본값 배포 내용", ["featuresWorld", "clientDefaults"], "world", () => "설정");
settingSection("advantages", "어드밴티지", "플레이어별 보유 개수 (지난 이야기 보상 등)", ["advantages"], "world",
  d => `${Object.values(d?.advantages?.holdings ?? {}).reduce((a, b) => a + b, 0)}개 보유`);
settingSection("dice", "주사위 통계", "이번 세션·전체 누적 굴림 기록", ["diceStats"], "world",
  d => `${Object.keys(d?.diceStats?.total?.users ?? {}).length}명 기록`);
settingSection("userData", "플레이어 표시 설정", "채팅 이름·글자 색, 입력 중 문구 (GM이 대신 저장한 몫)", ["userData"]);
settingSection("myFeatures", "내 기능 설정", "나에게만 적용되는 기능의 켜짐/꺼짐·옵션 (폰트, 테마 등)", ["featuresClient"], "client", () => "설정");
settingSection("notes", "내 메모", "개인 메모장 내용·위치·스타일·공개 범위", ["notes"], "client");
settingSection("sharedNotes", "모두의 메모 (서버 사본)", "플레이어들이 쓴 메모의 서버 사본과 공개 범위 (GM 열람용)", ["store.notes"]);
settingSection("commands", "나만의 명령어", "채팅 명령어 별칭", ["customCommands"], "client");
settingSection("myPresets", "내 프리셋", "내가 저장한 기능 프리셋", ["myPresets"], "client");
settingSection("recapDraft", "지난 이야기 초안", "마지막으로 쓴 지난 이야기 제목·줄거리", ["recapDraft"], "client", () => "초안");

/* 룰 항목: 등록된 룰셋의 설정(settings)과 backup 정의를 자동으로 모은다. */
function rulesSections() {
  const out = [];
  for (const rs of listRulesets()) {
    const label = game.i18n?.localize?.(rs.label) ?? rs.label ?? rs.id;
    const ns = rs.settingsNamespace ?? MODULE_ID;
    const keys = Object.entries(rs.settings ?? {});
    if (keys.length) {
      for (const scope of ["world", "client"]) {
        const ks = keys.filter(([, d]) => (d.scope ?? "world") === scope).map(([k]) => k);
        if (!ks.length) continue;
        out.push({
          id: `rules.${rs.id}.${scope}`, scope,
          label: `룰: ${label}${scope === "client" ? " (내 설정)" : ""}`,
          description: `${label} 룰 설정 ${ks.length}개: ${ks.map(k => game.i18n?.localize?.(rs.settings[k].name) ?? k).join(", ")}`,
          get: () => Object.fromEntries(ks.map(k => [k, read(k, ns)]).filter(([, v]) => v !== undefined)),
          set: async data => { for (const k of ks) if (data?.[k] !== undefined) await write(k, data[k], ns); },
          count: d => `${countOf(d)}개 설정`
        });
      }
    }
    if (rs.backup?.get) out.push({ id: `rules.${rs.id}.data`, scope: rs.backup.scope ?? "world", label: `룰: ${label} 데이터`,
      description: rs.backup.description ?? `${label} 룰 모듈의 데이터`, get: rs.backup.get, set: rs.backup.set, count: rs.backup.count ?? (d => `${countOf(d)}개`) });
  }
  // 활성 룰셋을 위로
  const active = getActiveRuleset()?.id;
  return out.sort((a, b) => (b.id.startsWith(`rules.${active}.`) ? 1 : 0) - (a.id.startsWith(`rules.${active}.`) ? 1 : 0));
}

/** 지금 저장할 수 있는 항목 목록 (패널 표시용) */
export function listBackupSections() {
  const all = [...rulesSections(), ...sections.values()];
  return all.filter(s => s.scope === "client" || game.user.isGM).map(s => {
    let data, summary = "";
    try { data = s.get(); summary = s.count(data); } catch { summary = "읽기 실패"; }
    return { ...s, summary, isRule: s.id.startsWith("rules."), isWorld: s.scope === "world" };
  });
}

/** 고른 항목을 파일 하나로 저장 */
export function exportBackup(ids) {
  const list = listBackupSections().filter(s => !ids || ids.includes(s.id));
  if (!list.length) return ui.notifications.warn("저장할 항목을 골라 주세요.");
  const out = {};
  for (const s of list) {
    try { out[s.id] = { label: s.label, description: s.description, scope: s.scope, data: s.get() }; }
    catch (err) { console.error(`crafter-core | 백업 항목 ${s.id} 읽기 실패`, err); }
  }
  const file = {
    kind: "crafter-backup",
    readme: "neleupaseu's Crafter Core Essential 백업 파일이에요. 기능 관리(Ctrl+Shift+K) > 도구 > 데이터 백업 > 불러오기에서 항목을 골라 되살릴 수 있어요.",
    version: game.modules.get(MODULE_ID)?.version, world: game.world?.title, system: game.system?.id,
    createdAt: new Date().toISOString(), by: game.user.name, sections: out
  };
  const onlyClient = list.every(s => s.scope === "client");
  download(file, `crafter-${onlyClient ? "내데이터" : "백업"}-${slug(game.world?.title ?? "world")}-${new Date().toISOString().slice(0, 10)}.json`);
}

/** 파일을 골라 항목별로 되살린다. 예전 형식(crafter-world / crafter-client)도 읽는다. */
export async function importBackup() {
  const file = await pickFile();
  if (!file) return false;
  let json;
  try { json = JSON.parse(await file.text()); } catch { ui.notifications.error("JSON 파일을 읽지 못했어요."); return false; }
  const secs = normalize(json);
  if (!secs) { ui.notifications.error("Crafter 백업 파일이 아니에요."); return false; }
  const known = new Map([...rulesSections(), ...sections.values()].map(s => [s.id, s]));
  const rows = Object.entries(secs).map(([id, s]) => {
    const def = known.get(id);
    const allowed = def && (def.scope === "client" || game.user.isGM);
    const why = !def ? "이 월드에 없는 항목 (룰 모듈이 꺼져 있나요?)" : !allowed ? "GM만 되살릴 수 있어요" : "";
    let summary = "";
    try { summary = def?.count?.(s.data) ?? ""; } catch { /* */ }
    return { id, def, allowed, why, label: s.label ?? def?.label ?? id, description: s.description ?? def?.description ?? "", summary, data: s.data };
  });
  const picked = await chooseSections(json, rows);
  if (!picked?.length) return false;
  for (const r of rows.filter(r => picked.includes(r.id))) {
    try { await r.def.set(r.data); }
    catch (err) { ui.notifications.error(`${r.label} 복원 실패: ${err.message ?? err}`); }
  }
  ui.notifications.info(`${picked.length}개 항목을 되살렸어요.`);
  return true;
}

function normalize(json) {
  if (json?.kind === "crafter-backup") return json.sections ?? {};
  const legacy = { "crafter-world": { "store.wiki": "wiki", "store.clues": "clues", playerTags: "tags", featuresWorld: "worldFeatures", userData: "userData" },
    "crafter-client": { featuresClient: "myFeatures", notes: "notes", customCommands: "commands" } }[json?.kind];
  if (!legacy) return null;
  const out = {};
  for (const [k, id] of Object.entries(legacy)) if (json.data?.[k] !== undefined) (out[id] ??= { data: {} }).data[k] = json.data[k];
  if (json.data?.clientDefaults !== undefined && out.worldFeatures) out.worldFeatures.data.clientDefaults = json.data.clientDefaults;
  return out;
}

function chooseSections(json, rows) {
  return new Promise(resolve => {
    const wrap = document.createElement("div");
    wrap.className = "crafter-center is-dim is-modal";
    wrap.id = "crafter-backup-import";
    wrap.innerHTML = `<form class="crafter-center__panel crafter-form tone-info crafter-backup-import" role="dialog" aria-modal="true">
      <header><i class="fa-solid fa-file-import"></i><h2>백업 불러오기</h2></header>
      <p class="crafter-form__intro">${esc(json.world ?? "")} · ${esc(json.by ?? "")} · ${json.createdAt ? new Date(json.createdAt).toLocaleString("ko-KR") : ""}<br>
        고른 항목은 <strong>지금 데이터를 덮어써요</strong>. 걱정되면 먼저 저장해 두세요.</p>
      <ul class="crafter-backup-list">${rows.map(r => `<li class="${r.allowed ? "" : "is-disabled"}"><label>
        <input type="checkbox" name="${esc(r.id)}" ${r.allowed ? "checked" : "disabled"}>
        <span><strong>${esc(r.label)}</strong> <em>${esc(r.summary)}</em><small>${esc(r.why || r.description)}</small></span></label></li>`).join("")}</ul>
      <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary">되살리기</button></footer></form>`;
    document.body.append(wrap);
    const form = wrap.querySelector("form");
    const done = v => { wrap.remove(); resolve(v); };
    wrap.querySelector("[data-cancel]").addEventListener("click", () => done(null));
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      done([...form.querySelectorAll("input:checked")].map(i => i.name));
    });
  });
}

function pickFile() {
  return new Promise(resolve => {
    const pick = document.createElement("input");
    pick.type = "file"; pick.accept = ".json,application/json";
    pick.addEventListener("change", () => resolve(pick.files?.[0] ?? null));
    pick.click();
  });
}

export function download(obj, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const slug = s => String(s).replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 40);
