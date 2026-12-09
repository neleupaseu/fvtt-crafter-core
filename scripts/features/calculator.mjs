import { esc, whenReady } from "../ui/overlay.mjs";
import { floatingWindow } from "../ui/window.mjs";
import { registerToolEntry, refreshToolsButton } from "./tools-menu.mjs";

/**
 * 계산기: 도크 '도구' 메뉴에서 연다. 테마(디자인 토큰)를 그대로 따른다.
 * 식은 직접 읽어서 계산한다(eval 없음): + - × ÷ % ( ) 소수점, 괄호 생략 곱셈은 지원하지 않는다.
 * 키보드: 숫자·연산자·Enter(=)·Backspace·Esc(지우기)
 */
const FEATURE = "calculator";
let win = null;
let expr = "";
let last = null;          // 직전 결과 (다음 식에서 이어 쓰기)
const history = [];

/* ───────── 계산 ───────── */

function tokenize(src) {
  const out = [];
  const s = src.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\s+/g, "");
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const num = s.slice(i, j);
      if ((num.match(/\./g) ?? []).length > 1) throw new Error("숫자 형식");
      out.push({ t: "n", v: Number(num) });
      i = j;
    } else if ("+-*/%()".includes(c)) { out.push({ t: c }); i++; }
    else throw new Error(`알 수 없는 글자: ${c}`);
  }
  return out;
}

/** 재귀 하강: expr := term (('+'|'-') term)* ; term := unary (('*'|'/') unary)* ; unary := '-' unary | postfix ; postfix := primary '%'? */
export function evaluate(src) {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i]?.t;
  const expr = () => {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = toks[i++].t; const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  };
  const term = () => {
    let v = unary();
    while (peek() === "*" || peek() === "/") {
      const op = toks[i++].t; const r = unary();
      if (op === "/" && r === 0) throw new Error("0으로 나눌 수 없어요");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const unary = () => {
    if (peek() === "-") { i++; return -unary(); }
    if (peek() === "+") { i++; return unary(); }
    let v = primary();
    while (peek() === "%") { i++; v = v / 100; }
    return v;
  };
  const primary = () => {
    const tk = toks[i++];
    if (!tk) throw new Error("식이 끝나지 않았어요");
    if (tk.t === "n") return tk.v;
    if (tk.t === "(") { const v = expr(); if (toks[i++]?.t !== ")") throw new Error("괄호를 닫아 주세요"); return v; }
    throw new Error("식을 읽을 수 없어요");
  };
  const v = expr();
  if (i < toks.length) throw new Error("식을 읽을 수 없어요");
  if (!Number.isFinite(v)) throw new Error("계산할 수 없어요");
  return Math.round(v * 1e10) / 1e10;
}

const fmt = n => Number(n).toLocaleString("ko-KR", { maximumFractionDigits: 10 });

/* ───────── 화면 ───────── */

const KEYS = [
  ["C", "clear", "is-muted"], ["(", "("], [")", ")"], ["÷", "÷", "is-op"],
  ["7", "7"], ["8", "8"], ["9", "9"], ["×", "×", "is-op"],
  ["4", "4"], ["5", "5"], ["6", "6"], ["−", "−", "is-op"],
  ["1", "1"], ["2", "2"], ["3", "3"], ["+", "+", "is-op"],
  ["%", "%"], ["0", "0"], [".", "."], ["=", "eq", "is-primary"]
];

export function openCalculator() {
  if (win?.el.isConnected) { win.el.querySelector(".cc-calc")?.focus(); return; }
  win = floatingWindow({ id: "crafter-calc", title: "계산기", icon: "fa-solid fa-calculator", className: "cc-ui crafter-calc", w: 280, h: 430,
    onClose: () => { win = null; } });
  win.el.style.height = "auto";
  win.body.innerHTML = `<div class="cc-calc" tabindex="0" aria-label="계산기 (키보드로 입력할 수 있어요)">
      <div class="cc-calc__screen">
        <div class="cc-calc__expr" data-expr></div>
        <div class="cc-calc__result" data-result aria-live="polite">0</div>
      </div>
      <div class="cc-calc__keys">${KEYS.map(([label, key, cls = ""]) =>
        `<button type="button" data-key="${esc(key)}" class="${cls}">${esc(label)}</button>`).join("")}
        <button type="button" data-key="back" class="is-muted cc-calc__back" aria-label="한 글자 지우기"><i class="fa-solid fa-delete-left"></i></button>
      </div>
      <ol class="cc-calc__history" data-history></ol>
    </div>`;
  const root = win.body.querySelector(".cc-calc");
  root.addEventListener("click", ev => {
    const b = ev.target.closest("[data-key]");
    if (b) press(b.dataset.key);
    const h = ev.target.closest("[data-use]");
    if (h) { expr += h.dataset.use; render(); }
  });
  root.addEventListener("keydown", ev => {
    const k = ev.key;
    let key = null;
    if (/^[0-9.()%]$/.test(k)) key = k;
    else if (k === "+") key = "+";
    else if (k === "-") key = "−";
    else if (k === "*" || k === "x") key = "×";
    else if (k === "/") key = "÷";
    else if (k === "Enter" || k === "=") key = "eq";
    else if (k === "Backspace") key = "back";
    else if (k === "Escape" || k === "Delete") key = "clear";
    if (!key) return;
    ev.preventDefault();
    ev.stopPropagation();
    press(key);
    root.querySelector(`[data-key="${key}"]`)?.classList.add("is-pressed");
    setTimeout(() => root.querySelector(".is-pressed")?.classList.remove("is-pressed"), 120);
  });
  render();
  root.focus();
}

function press(key) {
  if (key === "clear") { expr = ""; last = null; }
  else if (key === "back") expr = expr.slice(0, -1);
  else if (key === "eq") {
    if (!expr) return;
    try {
      const v = evaluate(expr);
      history.unshift({ expr, v });
      history.length = Math.min(history.length, 5);
      last = v;
      expr = "";
      return render(null, v);
    } catch (err) { return render(err.message); }
  } else {
    // 결과 바로 뒤에 연산자를 누르면 그 결과에 이어서 계산한다
    if (!expr && last != null && "+−×÷%".includes(key)) expr = String(last);
    expr += key;
  }
  render();
}

function render(error = null, result = null) {
  if (!win?.el.isConnected) return;
  const e = win.body.querySelector("[data-expr]");
  const r = win.body.querySelector("[data-result]");
  e.textContent = result != null ? `${history[0]?.expr ?? ""} =` : expr;
  r.classList.toggle("is-error", !!error);
  if (error) r.textContent = error;
  else if (result != null) r.textContent = fmt(result);
  else {
    // 입력 중에는 미리 계산해 흐리게 보여 준다
    let preview = "";
    try { if (expr && /[+−×÷%]/.test(expr)) preview = fmt(evaluate(expr)); } catch { /* 아직 덜 쓴 식 */ }
    r.textContent = preview || (expr ? "" : fmt(last ?? 0));
    r.classList.toggle("is-preview", !!preview);
  }
  win.body.querySelector("[data-history]").innerHTML = history.map(h =>
    `<li><span>${esc(h.expr)}</span><button type="button" data-use="${h.v}" title="이 값 넣기">${esc(fmt(h.v))}</button></li>`).join("");
}

export const calculatorFeature = {
  setup() {
    registerToolEntry({ feature: FEATURE, icon: "fa-solid fa-calculator", title: "계산기", sub: "+ − × ÷ %, 키보드로도 입력", open: openCalculator });
  },
  enable() { whenReady(refreshToolsButton); },
  disable() { whenReady(() => { win?.close(); win = null; refreshToolsButton(); }); }
};
