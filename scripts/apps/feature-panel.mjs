import { MODULE_ID } from "../constants.mjs";
import {
  listFeatures, listCategories, getFeatureState, canEdit,
  setFeatureEnabled, setFeatureOption, resetFeature
} from "../features/registry.mjs";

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
      toggleDetails: FeaturePanel.#onToggleDetails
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
  #expanded = new Set();
  #hookId = null;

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

    return { categories, isGM, total, enabledCount, query: this.#query };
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

function applyFilter(el, query) {
  const q = query.trim().toLowerCase();
  el.querySelectorAll("[data-feature-id]").forEach(card => {
    card.hidden = !!q && !card.dataset.search.includes(q);
  });
  el.querySelectorAll(".crafter-panel__category").forEach(sec => {
    sec.hidden = ![...sec.querySelectorAll("[data-feature-id]")].some(c => !c.hidden);
  });
}
