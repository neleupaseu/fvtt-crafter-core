import { MODULE_ID } from "../constants.mjs";
import {
  listFeatures, listCategories, getFeatureState, canEdit,
  setFeatureEnabled, setFeatureOption, resetFeature,
  applyPreset, publishClientDefaults, hasClientDefaults
} from "../features/registry.mjs";
import { runDiagnostics, reportText } from "../tools/diagnostics.mjs";
import { exportWorldData, exportMyData, importData } from "../tools/backup.mjs";
import { showIntro } from "../features/intro.mjs";
import { exportChat, defaultTitle } from "../tools/chat-export.mjs";
import { openTagEditor } from "../features/handout.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const loc = s => (s ? game.i18n.localize(s) : "");

/**
 * 인게임 기능 관리 창.
 * 분류별로 기능 카드를 보여 주고, 스위치로 바로 켜고 끄며, 켜진 기능의 세부 옵션을 조절한다.
 * 저장 버튼 없이 바꾸는 즉시 적용된다.
 */
export class FeaturePanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "crafter-feature-panel",
    classes: ["crafter-panel"],
    window: { title: "CRAFTER.Panel.Title", icon: "fa-solid fa-sliders", resizable: true },
    position: { width: 640, height: 720 },
    actions: {
      resetFeature: FeaturePanel.#onReset,
      toggleDetails: FeaturePanel.#onToggleDetails,
      switchTab: FeaturePanel.#onSwitchTab,
      exportChat: FeaturePanel.#onExportChat,
      editTags: () => openTagEditor(),
      applyPreset: FeaturePanel.#onPreset,
      runDiag: FeaturePanel.#onRunDiag,
      copyDiag: FeaturePanel.#onCopyDiag,
      exportWorld: () => exportWorldData(),
      exportMine: () => exportMyData(),
      importData: () => importData(),
      publishDefaults: FeaturePanel.#onPublishDefaults,
      clearDefaults: FeaturePanel.#onClearDefaults,
      showIntro: () => showIntro()
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/feature-panel.hbs`, scrollable: [".crafter-panel__list"] }
  };

  static #instance;
  static open() {
    this.#instance ??= new FeaturePanel();
    return this.#instance.render({ force: true });
  }

  #query = "";
  #tab = "features";
  #expanded = new Set();
  #hookId = null;
  #diag = null;
  #diagRunning = false;

  async _prepareContext(options) {
    const isGM = game.user.isGM;
    const features = listFeatures();
    const total = features.length;
    let enabledCount = 0;

    const categories = listCategories().map(cat => {
      const items = features.filter(f => f.category === cat.id).map(f => {
        const state = getFeatureState(f.id);
        if (state.enabled) enabledCount++;
        const editable = canEdit(f);
        return {
          id: f.id,
          title: loc(f.title),
          description: loc(f.description),
          source: f.source ?? "",
          module: f.module !== MODULE_ID ? (game.modules.get(f.module)?.title ?? f.module) : "",
          scopeLabel: loc(f.scope === "world" ? "CRAFTER.Panel.ScopeWorld" : "CRAFTER.Panel.ScopeClient"),
          scopeClass: f.scope,
          enabled: state.enabled,
          locked: !editable,
          hasOptions: f.options.length > 0,
          expanded: this.#expanded.has(f.id),
          search: `${loc(f.title)} ${loc(f.description)} ${f.id}`.toLowerCase(),
          options: f.options.map(o => prepareOption(f, o, state.options[o.key], editable))
        };
      });
      return { id: cat.id, label: loc(cat.label), features: items, count: items.length };
    }).filter(c => c.count > 0);

    return {
      categories, isGM, total, enabledCount, query: this.#query,
      tab: this.#tab, isFeaturesTab: this.#tab === "features", isToolsTab: this.#tab === "tools",
      exportTitle: defaultTitle(),
      hasDefaults: hasClientDefaults(),
      diag: this.#diag && groupDiag(this.#diag),
      diagRunning: this.#diagRunning,
      diagSummary: this.#diag && {
        ok: this.#diag.filter(x => x.ok === true).length,
        fail: this.#diag.filter(x => x.ok === false).length,
        skip: this.#diag.filter(x => x.ok == null).length
      },
      messageCount: game.messages?.contents.filter(m => m.visible).length ?? 0
    };
  }

  _onFirstRender(context, options) {
    // 다른 사용자(GM)가 월드 기능을 바꾸면 창도 새로 그린다.
    this.#hookId = Hooks.on("crafterCore.featuresChanged", () => this.render());
  }

  _onClose(options) {
    if (this.#hookId != null) Hooks.off("crafterCore.featuresChanged", this.#hookId);
    this.#hookId = null;
  }

  _onRender(context, options) {
    const el = this.element;

    el.querySelectorAll("input[data-toggle]").forEach(input =>
      input.addEventListener("change", ev => setFeatureEnabled(ev.currentTarget.dataset.toggle, ev.currentTarget.checked)));

    el.querySelectorAll("[data-option]").forEach(input =>
      input.addEventListener("change", ev => {
        const t = ev.currentTarget;
        let value = t.type === "checkbox" ? t.checked : t.value;
        if (t.type === "number" || t.type === "range") value = Number(value);
        setFeatureOption(t.dataset.feature, t.dataset.option, value);
      }));

    // range 슬라이더 옆 숫자 미리보기
    el.querySelectorAll("input[type=range][data-option]").forEach(input =>
      input.addEventListener("input", ev => {
        const out = ev.currentTarget.parentElement.querySelector("output");
        if (out) out.value = ev.currentTarget.value;
      }));

    // 내보내기: HTML 전용 옵션은 HTML일 때만, '최근 N개'는 범위가 recent일 때만
    const exp = el.querySelector("form.crafter-export");
    if (exp) {
      exp.addEventListener("submit", ev => ev.preventDefault());
      const sync = () => {
        const html = exp.elements.format.value === "html";
        exp.querySelectorAll("[data-html-only]").forEach(n => n.hidden = !html);
        exp.querySelector("[data-recent]").hidden = exp.elements.range.value !== "recent";
      };
      exp.addEventListener("change", sync);
      sync();
    }

    const search = el.querySelector("input[name=crafter-search]");
    search?.addEventListener("input", ev => {
      this.#query = ev.currentTarget.value;
      applyFilter(el, this.#query);
    });
    applyFilter(el, this.#query);
  }

  static async #onReset(event, target) {
    const id = target.closest("[data-feature-id]")?.dataset.featureId;
    if (id) await resetFeature(id);
  }

  static #onSwitchTab(event, target) {
    this.#tab = target.dataset.tab;
    this.render();
  }

  static async #onExportChat(event, target) {
    const f = this.element.querySelector("form.crafter-export");
    const v = name => f.elements[name];
    target.disabled = true;
    try {
      await exportChat({
        format: v("format").value,
        range: v("range").value,
        recent: Number(v("recent").value) || 100,
        whispers: v("whispers").checked,
        rolls: v("rolls").checked,
        portraits: v("portraits").checked,
        embed: v("embed").checked,
        theme: v("theme").value,
        title: v("title").value
      });
    } finally { target.disabled = false; }
  }

  static async #onPreset(event, target) {
    const preset = target.dataset.preset;
    const label = { light: "가볍게", default: "기본", all: "모두 켜기" }[preset];
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: `프리셋: ${label}` },
      content: `<p>내가 바꿀 수 있는 기능 전체에 <strong>${label}</strong> 프리셋을 적용할까요?</p>
        <p class="hint">${game.user.isGM ? "월드 기능(모두에게 적용)도 함께 바뀌어요." : "내 화면에만 적용돼요."}</p>`
    });
    if (!ok) return;
    await applyPreset(preset);
    ui.notifications.info(`프리셋 '${label}'을 적용했어요.`);
  }

  static async #onRunDiag() {
    this.#diagRunning = true;
    await this.render();
    try { this.#diag = await runDiagnostics(); }
    catch (err) { this.#diag = [{ group: "진단", name: "진단 실행", ok: false, detail: err?.message ?? String(err) }]; }
    this.#diagRunning = false;
    this.render();
  }

  static async #onCopyDiag() {
    if (!this.#diag) return;
    const text = reportText(this.#diag);
    try { await navigator.clipboard.writeText(text); ui.notifications.info("진단 결과를 복사했어요."); }
    catch { console.log(text); ui.notifications.warn("복사가 막혀서 콘솔(F12)에 출력했어요."); }
  }

  static async #onPublishDefaults() {
    await publishClientDefaults(false);
    ui.notifications.info("내 개인 설정을 플레이어 기본값으로 배포했어요. 직접 바꾼 적 없는 기능에만 적용돼요.");
    this.render();
  }

  static async #onClearDefaults() {
    await publishClientDefaults(true);
    ui.notifications.info("플레이어 기본값 배포를 취소했어요.");
    this.render();
  }

  static #onToggleDetails(event, target) {
    const card = target.closest("[data-feature-id]");
    const id = card?.dataset.featureId;
    if (!id) return;
    if (this.#expanded.has(id)) this.#expanded.delete(id);
    else this.#expanded.add(id);
    card.classList.toggle("is-expanded");
    target.setAttribute("aria-expanded", card.classList.contains("is-expanded"));
  }
}

function prepareOption(feature, opt, value, editable) {
  const choices = typeof opt.choices === "function" ? opt.choices() : (opt.choices ?? {});
  return {
    key: opt.key,
    feature: feature.id,
    label: loc(opt.label),
    hint: loc(opt.hint),
    value,
    disabled: !editable,
    isBoolean: opt.type === "boolean",
    isSelect: opt.type === "select",
    isNumber: opt.type === "number",
    isColor: opt.type === "color",
    isString: opt.type === "string",
    min: opt.min, max: opt.max, step: opt.step ?? 1,
    choices: Object.entries(choices).map(([k, label]) => ({ value: k, label: loc(label), selected: k === value }))
  };
}

function groupDiag(results) {
  const groups = [];
  for (const r of results) {
    let g = groups.at(-1);
    if (!g || g.name !== r.group) groups.push(g = { name: r.group, items: [] });
    g.items.push({ ...r, cls: r.ok === true ? "ok" : r.ok === false ? "fail" : "skip",
      icon: r.ok === true ? "fa-circle-check" : r.ok === false ? "fa-circle-xmark" : "fa-circle-minus" });
  }
  return groups;
}

function applyFilter(el, query) {
  const q = query.trim().toLowerCase();
  el.querySelectorAll("[data-feature-id]").forEach(card => {
    card.hidden = !!q && !card.dataset.search.includes(q);
  });
  el.querySelectorAll(".crafter-panel__category").forEach(sec => {
    sec.hidden = ![...sec.querySelectorAll("[data-feature-id]")].some(c => !c.hidden);
  });
}
