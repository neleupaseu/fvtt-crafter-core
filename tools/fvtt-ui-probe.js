// FVTT 화면 구조·CSS 진단: Foundry에서 F12 → 콘솔에 붙여 넣고 Enter. 결과가 클립보드에 복사된다(읽기만 함).
// 처음 붙여 넣을 때 경고가 뜨면 콘솔에 `allow pasting`을 직접 타이핑한 뒤 다시 붙여 넣는다.
// 필요한 요소에 맞게 S(선택자 목록)와 V(CSS 변수 목록)만 바꿔서 사용자에게 보낸다.
(() => {
  const S = ["#sidebar", "#sidebar-tabs", "#sidebar-tabs .ui-control.active", "#sidebar-content", "#sidebar-content > .active",
    "#chat .chat-scroll", "#chat .chat-log", "#chat .chat-message", "#chat-message", "#chat-message > *",
    "#chat-message .editor-container", "#chat-message .editor-content", "#chat-notifications"];
  const V = ["--background", "--sidebar-background", "--color-cool-5", "--color-cool-5-90", "--color-cool-4", "--chat-input-height"];
  const o = { html: document.documentElement.className, body: document.body.className, modules: [...game.modules].filter(m => m.active).map(m => m.id), vars: {} };
  const root = getComputedStyle(document.querySelector("#sidebar") || document.body);
  for (const v of V) o.vars[v] = root.getPropertyValue(v);
  const walk = (rs, el, out, src) => {
    for (const r of rs) {
      if (r.selectorText) {
        try { if (el.matches(r.selectorText) && /background|border|color|placeholder|position|height|width|content|animation|transition/.test(r.style.cssText)) out.push(`${src} | ${r.cssText.slice(0, 260)}`); } catch { /* */ }
      }
      if (r.cssRules) walk(r.cssRules, el, out, src);
    }
  };
  for (const s of S) {
    const el = document.querySelector(s);
    if (!el) { o[s] = null; continue; }
    const c = getComputedStyle(el), rules = [];
    for (const sh of document.styleSheets) { try { walk(sh.cssRules, el, rules, (sh.href || "inline").split("/").pop()); } catch { /* */ } }
    o[s] = { tag: el.tagName, cls: el.className, parent: el.parentElement && `${el.parentElement.tagName}#${el.parentElement.id}.${el.parentElement.className}`,
      bg: c.backgroundColor, pos: c.position, h: c.height, rules: rules.slice(-25), html: el.outerHTML.slice(0, 500) };
  }
  copy(JSON.stringify(o, null, 1));
  return "복사됨: 채팅에 붙여 주세요";
})();
