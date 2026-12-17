import { esc } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import {
  listRuleProfiles, getRuleProfile, baseProfile, autoProfile, setRuleProfile, exportProfileData, PROFILE_CHANGED
} from "../api/rule-profiles.mjs";
import { download } from "./backup.mjs";
import { MODULE_ID } from "../constants.mjs";

/**
 * 룰 프로필 편집기 (GM): 주사위 판정 기준과 지난 이야기 보상을 룰에 맞게 고친다.
 * 기본 프로필을 고르고, 필요한 부분만 고쳐 '직접 설정'으로 저장한다. 파일로 다른 월드에 옮길 수 있다.
 */
let win = null;
let draft = null;

const TONES = { good: "좋음", bad: "나쁨", info: "기타" };

export function openProfileEditor() {
  if (!game.user.isGM) return ui.notifications.warn("룰 프로필은 GM만 고칠 수 있어요.");
  draft = foundry.utils.deepClone(getRuleProfile());
  if (win?.el.isConnected) return render();
  win = floatingWindow({ id: "crafter-profile", title: "룰 프로필", icon: "fa-solid fa-scale-balanced", className: "crafter-profile cc-ui", w: 600, h: 680,
    onClose: () => { win = null; } });
  win.body.addEventListener("input", onInput);
  win.body.addEventListener("change", onChange);
  win.body.addEventListener("click", onClick);
  render();
}

function render() {
  if (!win) return;
  const cur = game.settings.get(MODULE_ID, "ruleProfile") ?? {};
  const auto = autoProfile();
  const isCustom = !!cur.custom;
  win.body.innerHTML = `
    <section class="cc-section">
      <label class="cc-row"><span>기본 프로필</span>
        <select data-base>
          <option value="auto" ${(cur.base ?? "auto") === "auto" ? "selected" : ""}>자동 (지금: ${esc(auto.label)})</option>
          ${listRuleProfiles().map(p => `<option value="${p.id}" ${cur.base === p.id ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
        </select></label>
      <p class="cc-hint">${isCustom ? `<i class="fa-solid fa-pen"></i> 직접 고친 설정을 쓰는 중이에요. <button type="button" class="cc-link" data-revert>기본 프로필로 되돌리기</button>` : esc(baseProfile().description || "")}</p>
      <label class="cc-row"><span>프로필 이름</span><input type="text" data-k="label" value="${esc(draft.label)}"></label>
    </section>

    <section class="cc-section">
      <h4><i class="fa-solid fa-dice-d20"></i> 주사위 판정 기준 <small>주사위 통계에 쓰여요</small></h4>
      <label class="cc-row"><span>규칙이 없는 주사위</span>
        <select data-k="defaultDir"><option value="high" ${draft.defaultDir !== "low" ? "selected" : ""}>높을수록 좋음</option><option value="low" ${draft.defaultDir === "low" ? "selected" : ""}>낮을수록 좋음</option></select></label>
      ${draft.dice.map((d, i) => `<div class="cc-card" data-die="${i}">
        <div class="cc-card__head">
          <label>d<input type="number" min="2" max="1000" data-d="faces" value="${d.faces}"></label>
          <input type="text" data-d="label" aria-label="주사위 이름" value="${esc(d.label)}" placeholder="이름 (예: 판정)">
          <select data-d="dir"><option value="high" ${d.dir !== "low" ? "selected" : ""}>높을수록 좋음</option><option value="low" ${d.dir === "low" ? "selected" : ""}>낮을수록 좋음</option></select>
          <button type="button" class="cc-icon" data-del-die aria-label="주사위 삭제"><i class="fa-solid fa-trash"></i></button>
        </div>
        <table class="cc-table"><thead><tr><th>결과 이름</th><th>최소</th><th>최대</th><th>성격</th><th></th></tr></thead><tbody>
        ${d.outcomes.map((o, j) => `<tr data-o="${j}">
          <td><input type="text" data-o-k="label" value="${esc(o.label)}"></td>
          <td><input type="number" data-o-k="min" value="${o.min}"></td>
          <td><input type="number" data-o-k="max" value="${o.max}"></td>
          <td><select data-o-k="tone">${Object.entries(TONES).map(([k, v]) => `<option value="${k}" ${o.tone === k ? "selected" : ""}>${v}</option>`).join("")}</select></td>
          <td><button type="button" class="cc-icon" data-del-o aria-label="구간 삭제"><i class="fa-solid fa-xmark"></i></button></td></tr>`).join("")}
        </tbody></table>
        <button type="button" class="cc-link" data-add-o><i class="fa-solid fa-plus"></i> 결과 구간 추가</button>
      </div>`).join("")}
      <button type="button" data-add-die><i class="fa-solid fa-plus"></i> 주사위 규칙 추가</button>
    </section>

    <section class="cc-section">
      <h4><i class="fa-solid fa-gift"></i> 지난 이야기 보상 <small>어드밴티지 이름과 개수</small></h4>
      <div class="cc-grid3">
        <label class="cc-field"><span>아이콘</span><input type="text" data-r="icon" value="${esc(draft.reward.icon)}" maxlength="4"></label>
        <label class="cc-field"><span>이름</span><input type="text" data-r="label" value="${esc(draft.reward.label)}"></label>
        <label class="cc-field"><span>개수</span><input type="number" min="1" max="10" data-r="amount" value="${draft.reward.amount}"></label>
      </div>
      <label class="cc-field"><span>설명 (플레이어에게 보여요)</span><input type="text" data-r="note" value="${esc(draft.reward.note ?? "")}" placeholder="예: 다음 판정 하나에 보너스 주사위 1개"></label>
      <p class="cc-hint">보상을 줄지, 얼마나 자주 줄지는 기능 관리 > 지난 이야기 옵션에서 정해요.</p>
    </section>

    <footer class="cc-footer">
      <button type="button" data-import><i class="fa-solid fa-file-import"></i> 불러오기</button>
      <button type="button" data-export><i class="fa-solid fa-file-export"></i> 내보내기</button>
      <span class="cc-spacer"></span>
      <button type="button" class="is-primary" data-save><i class="fa-solid fa-floppy-disk"></i> 저장</button>
    </footer>`;
}

function onInput(ev) {
  const t = ev.target;
  const num = t.type === "number" ? Number(t.value) : t.value;
  if (t.dataset.k) draft[t.dataset.k] = num;
  else if (t.dataset.r) draft.reward[t.dataset.r] = num;
  else if (t.dataset.d) draft.dice[t.closest("[data-die]").dataset.die][t.dataset.d] = num;
  else if (t.dataset.oK) {
    const d = draft.dice[t.closest("[data-die]").dataset.die];
    d.outcomes[t.closest("[data-o]").dataset.o][t.dataset.oK] = num;
  }
}

async function onChange(ev) {
  onInput(ev);
  if (ev.target.dataset.base != null) {
    await setRuleProfile({ base: ev.target.value, custom: null });
    draft = foundry.utils.deepClone(getRuleProfile());
    render();
  }
}

async function onClick(ev) {
  const b = ev.target.closest("button");
  if (!b) return;
  const die = b.closest("[data-die]")?.dataset.die;
  if (b.dataset.addDie != null) draft.dice.push({ faces: 20, label: "", dir: "high", outcomes: [] });
  else if (b.dataset.delDie != null) draft.dice.splice(die, 1);
  else if (b.dataset.addO != null) { const d = draft.dice[die]; d.outcomes.push({ label: "", min: d.faces, max: d.faces, tone: "good" }); }
  else if (b.dataset.delO != null) draft.dice[die].outcomes.splice(b.closest("[data-o]").dataset.o, 1);
  else if (b.dataset.revert != null) { await setRuleProfile({ custom: null }); draft = foundry.utils.deepClone(getRuleProfile()); }
  else if (b.dataset.save != null) {
    const { id, systems, ...custom } = draft;
    custom.dice = custom.dice.filter(d => d.faces >= 2).map(d => ({ ...d, outcomes: d.outcomes.filter(o => o.label) }));
    await setRuleProfile({ custom });
    ui.notifications.info("룰 프로필을 저장했어요. 주사위 통계와 보상에 바로 반영돼요.");
  }
  else if (b.dataset.export != null) download(exportProfileData(draft), `crafter-룰프로필-${draft.label}.json`);
  else if (b.dataset.import != null) return importProfile();
  else return;
  render();
}

function importProfile() {
  const pick = document.createElement("input");
  pick.type = "file"; pick.accept = ".json,application/json";
  pick.addEventListener("change", async () => {
    try {
      const json = JSON.parse(await pick.files[0].text());
      if (json.kind !== "crafter-rule-profile" || !json.profile) throw new Error("룰 프로필 파일이 아니에요.");
      draft = { ...foundry.utils.deepClone(getRuleProfile()), ...json.profile };
      render();
      ui.notifications.info("불러왔어요. 확인한 뒤 저장을 눌러 주세요.");
    } catch (err) { ui.notifications.error(err.message ?? "불러오지 못했어요."); }
  });
  pick.click();
}

Hooks.on(PROFILE_CHANGED, () => { if (win && !win.el.contains(document.activeElement)) { draft = foundry.utils.deepClone(getRuleProfile()); render(); } });
