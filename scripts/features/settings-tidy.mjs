import { isEnabled } from "./registry.mjs";
import { esc, toast } from "../ui/overlay.mjs";

/**
 * 설정 창 정리
 *  - 설정 창(SettingsConfig): 모든 분류를 가로지르는 설정 검색
 *  - 모듈 관리 창(ModuleManagement): 켜진 모듈 목록 내보내기 / 불러오기
 */
const FEATURE = "settings-tidy";
const el = x => (x instanceof HTMLElement ? x : x?.[0]);

function onRenderSettings(app, html) {
  const root = el(html) ?? el(app.element);
  if (!isEnabled(FEATURE) || !root || root.querySelector(".crafter-settings-search")) return;
  const content = root.querySelector(".window-content") ?? root;
  const bar = document.createElement("div");
  bar.className = "crafter-settings-search";
  bar.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i>
    <input type="search" placeholder="모든 설정에서 검색 (이름, 설명)" aria-label="설정 검색">
    <span class="crafter-settings-search__count"></span>`;
  content.prepend(bar);
  const input = bar.querySelector("input");
  const count = bar.querySelector(".crafter-settings-search__count");
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    root.classList.toggle("crafter-searching", !!q);
    let n = 0;
    root.querySelectorAll(".form-group").forEach(g => {
      const hit = !q || g.textContent.toLowerCase().includes(q);
      g.classList.toggle("crafter-hide", !hit);
      if (q && hit) n++;
    });
    // 결과가 없는 분류 제목/구역은 접는다
    root.querySelectorAll("section, fieldset").forEach(sec => {
      if (!sec.querySelector(".form-group")) return;
      sec.classList.toggle("crafter-hide", !!q && !sec.querySelector(".form-group:not(.crafter-hide)"));
    });
    count.textContent = q ? `${n}개` : "";
  });
}

function onRenderModules(app, html) {
  const root = el(html) ?? el(app.element);
  if (!isEnabled(FEATURE) || !root || root.querySelector(".crafter-modlist")) return;
  const content = root.querySelector(".window-content") ?? root;
  const bar = document.createElement("div");
  bar.className = "crafter-modlist";
  bar.innerHTML = `<span><i class="fa-solid fa-list-check"></i> 모듈 목록</span>
    <button type="button" data-export><i class="fa-solid fa-file-export"></i> 내보내기</button>
    <button type="button" data-import><i class="fa-solid fa-file-import"></i> 불러오기</button>`;
  content.prepend(bar);

  bar.querySelector("[data-export]").addEventListener("click", () => {
    const active = game.modules.filter(m => m.active).map(m => ({ id: m.id, title: m.title, version: m.version }));
    const data = JSON.stringify({ world: game.world.title, exported: new Date().toISOString(), modules: active }, null, 2);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    a.download = `모듈목록-${game.world.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });

  bar.querySelector("[data-import]").addEventListener("click", () => {
    const pick = document.createElement("input");
    pick.type = "file"; pick.accept = ".json,application/json";
    pick.addEventListener("change", async () => {
      try {
        const json = JSON.parse(await pick.files[0].text());
        const ids = new Set((json.modules ?? []).map(m => m.id ?? m));
        let on = 0; const missing = [];
        for (const id of ids) if (!game.modules.get(id)) missing.push(id);
        // 체크박스만 바꿔 두고, 저장은 사용자가 창의 저장 버튼으로 한다 (되돌리기 쉬움)
        root.querySelectorAll("input[type=checkbox][name]").forEach(cb => {
          if (!game.modules.get(cb.name)) return;
          const want = ids.has(cb.name);
          if (cb.checked !== want) { cb.checked = want; cb.dispatchEvent(new Event("change", { bubbles: true })); }
          if (want) on++;
        });
        toast({ icon: "fa-solid fa-file-import", title: `모듈 ${on}개를 켜도록 표시했어요`,
          body: `저장 버튼을 눌러야 적용돼요.${missing.length ? ` 설치 안 된 모듈 ${missing.length}개: ${missing.slice(0, 5).join(", ")}` : ""}`, duration: 9000 });
      } catch (err) {
        ui.notifications.error("모듈 목록 파일을 읽지 못했어요.");
        console.error(err);
      }
    });
    pick.click();
  });
}

export const settingsTidyFeature = {
  setup() {
    Hooks.on("renderSettingsConfig", onRenderSettings);
    Hooks.on("renderModuleManagement", onRenderModules);
  }
};
