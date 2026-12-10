/**
 * 화면 위에 띄우는 공통 UI 조각들: 도크(왼쪽 아래), 토스트, 모달, 전체 화면 오버레이.
 * Foundry 창(ApplicationV2)이 아니라 가벼운 DOM이라 v14 UI 구조 변화에 덜 민감하다.
 */

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ───────── 도크: 접속자 목록 바로 위, 왼쪽 아래 ───────── */
let dock = null;
let dockObserver = null;

export function getDock() {
  if (dock?.isConnected) return dock;
  dock = document.createElement("div");
  dock.id = "crafter-dock";
  dock.innerHTML = `<div class="crafter-dock__stack" data-slot="timers"></div><div class="crafter-dock__stack" data-slot="stack"></div><div class="crafter-dock__row" data-slot="row"></div>`;
  document.body.append(dock);
  // 메뉴는 한 번에 하나만: 다른 메뉴 버튼을 누르면 열려 있던 메뉴를 먼저 닫는다
  dock.addEventListener("click", ev => {
    const b = ev.target.closest(".crafter-dock-btn[aria-haspopup]");
    if (!b) return;
    dock.querySelectorAll('.crafter-dock-btn[aria-expanded="true"]').forEach(o => { if (o !== b) o.click(); });
  }, true);
  window.addEventListener("resize", positionDock);
  positionDock();
  return dock;
}

/** 접속자 목록(#players) 바로 위에 붙인다. 목록이 없으면 왼쪽 아래 기본 위치 */
export function positionDock() {
  if (!dock) return;
  const players = document.getElementById("players");
  // 접속자 목록 크기가 바뀌면(접속/퇴장) 따라 움직인다.
  if (players && !dockObserver && "ResizeObserver" in window) {
    dockObserver = new ResizeObserver(positionDock);
    dockObserver.observe(players);
  }
  const rect = players?.getBoundingClientRect();
  if (rect && rect.height > 0) {
    dock.style.left = `${Math.max(8, rect.left)}px`;
    dock.style.bottom = `${Math.max(8, window.innerHeight - rect.top + 8)}px`;
  } else {
    dock.style.left = "12px";
    dock.style.bottom = "120px";
  }
}

export function dockSlot(name) {
  return getDock().querySelector(`[data-slot="${name}"]`);
}

/**
 * 도크 메뉴 키보드: ↑↓(Home/End)로 항목 이동, Esc로 닫고 버튼으로 초점 돌려주기, Tab이면 닫기.
 * 열 때 첫 항목에 초점을 준다 (마우스로 열면 초점 테두리는 보이지 않는다).
 */
export function bindMenuKeys(menu, btn, close) {
  const items = () => [...menu.querySelectorAll("button:not([disabled])")];
  menu.addEventListener("keydown", ev => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); close(); btn?.focus(); }
    else if (ev.key === "Tab") close();
    else if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      list[(i + (ev.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
    } else if (ev.key === "Home" || ev.key === "End") { ev.preventDefault(); (ev.key === "Home" ? list[0] : list.at(-1))?.focus(); }
  });
  items()[0]?.focus({ preventScroll: true });
}

/* ───────── 오른쪽 위 모서리: 접속 상태·도움말·진단처럼 늘 떠 있는 작은 버튼 ───────── */
let corner = null;
let cornerObserver = null;

/** 오른쪽 사이드바 바로 왼쪽, 화면 위쪽에 붙인다 */
export function positionCorner() {
  if (!corner) return;
  const side = document.getElementById("sidebar") ?? document.getElementById("ui-right");
  if (side && !cornerObserver && "ResizeObserver" in window) {
    cornerObserver = new ResizeObserver(positionCorner);
    cornerObserver.observe(side);
  }
  const rect = side?.getBoundingClientRect();
  let right = rect && rect.width > 0 && rect.left > window.innerWidth / 2 ? Math.max(12, window.innerWidth - rect.left + 10) : 12;
  right = freeRight(right);
  corner.style.right = `${right}px`;
  document.documentElement.style.setProperty("--crafter-corner-right", `${right}px`);
}

/** 다른 UI(사이드바 단추, 다른 모듈 버튼 등)와 겹치면 겹치지 않을 때까지 왼쪽으로 민다 */
function freeRight(start) {
  if (typeof document.elementsFromPoint !== "function") return start;
  const r = corner.getBoundingClientRect();
  const w = (r.width || 160) - 34, top = 8, h = 30;   // 바깥 투명 여백을 빼고 버튼 줄만 본다
  const ignore = el => el === document.documentElement || el === document.body || corner.contains(el)
    || el.matches?.("canvas, #board, #interface, #ui-top, #ui-middle, #ui-right, #ui-left, #ui-bottom, .crafter-diag-pop, #crafter-diag-pop")
    || !!el.closest?.("#scene-navigation, #navigation");   // 마우스를 대면 펼쳐지는 장면 탐색 바는 피할 대상이 아니다
  const busy = right => {
    const x0 = window.innerWidth - right - w;
    for (const fx of [0.02, 0.35, 0.65, 0.98]) for (const fy of [0.1, 0.5, 0.95, 1.4]) {
      const hits = document.elementsFromPoint(x0 + w * fx, top + h * fy);
      if (hits.some(el => !ignore(el))) return true;
    }
    return false;
  };
  for (let right = start; right < start + 420; right += 8) if (!busy(right)) return right;
  return start;
}

export function cornerSlot() {
  if (!corner?.isConnected) {
    corner = document.createElement("div");
    corner.id = "crafter-corner";
    corner.innerHTML = `<div class="crafter-dock__row" data-slot="corner"></div>`;
    document.body.append(corner);
    window.addEventListener("resize", positionCorner);
    positionCorner();
    // 다른 모듈 UI가 늦게 그려지는 경우가 있어 한 번 더 맞춘다
    setTimeout(positionCorner, 1500);
  }
  return corner.querySelector("[data-slot]");
}

/** 도크·모서리가 비면 치운다 */
export function cleanupDock() {
  if (corner && !corner.querySelector("[data-slot]")?.children.length) {
    cornerObserver?.disconnect();
    cornerObserver = null;
    window.removeEventListener("resize", positionCorner);
    corner.remove();
    corner = null;
  }
  if (!dock) return;
  const empty = [...dock.querySelectorAll("[data-slot]")].every(s => !s.children.length);
  if (empty) {
    dockObserver?.disconnect();
    dockObserver = null;
    window.removeEventListener("resize", positionDock);
    dock.remove();
    dock = null;
  }
}

/* ───────── 토스트: 화면 위쪽 가운데, 잠깐 보였다 사라짐 ─────────
 * 알림 기준: 세션 소식(다른 사람의 행동, 복귀, 시간 끝, 보상, 버튼이 필요한 안내)은 토스트.
 * 내가 방금 한 조작의 결과·오류는 Foundry 기본 알림(ui.notifications). */
export function toast({ icon = "fa-solid fa-circle-info", title, body = "", tone = "info", duration = 6000, actions = [] }) {
  let box = document.getElementById("crafter-toasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "crafter-toasts";
    box.setAttribute("aria-live", "polite");
    document.body.append(box);
  }
  const el = document.createElement("div");
  el.className = `crafter-toast tone-${tone}`;
  el.innerHTML = `<i class="${icon}"></i><div class="crafter-toast__text"><strong>${esc(title)}</strong>${body ? `<span>${esc(body)}</span>` : ""}<div class="crafter-toast__actions"></div></div>
    <button type="button" class="crafter-toast__close" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button>`;
  const close = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 250); };
  el.querySelector(".crafter-toast__close").addEventListener("click", close);
  const bar = el.querySelector(".crafter-toast__actions");
  for (const a of actions) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = a.label;
    b.addEventListener("click", () => { a.onClick(); close(); });
    bar.append(b);
  }
  box.append(el);
  if (duration > 0) setTimeout(close, duration);
  return { el, close };
}

/* ───────── 어두운 배경 + 가운데 창 ─────────
 * 배경은 살짝 어둡게만 하고 클릭은 통과시켜(채팅 등 사용 가능) 진행을 막지 않는다. */
export function centerPanel({ id, html, className = "", dim = true }) {
  document.getElementById(id)?.remove();
  const wrap = document.createElement("div");
  wrap.id = id;
  wrap.className = `crafter-center ${dim ? "is-dim" : ""} ${className}`;
  wrap.innerHTML = `<div class="crafter-center__panel" role="dialog" aria-modal="false">${html}</div>`;
  document.body.append(wrap);
  return wrap;
}

/* ───────── 입력 모달 ───────── */
/**
 * 간단한 입력 창. fields: [{ name, label, type: "text"|"textarea"|"number"|"checkbox"|"radio", ... }]
 * @returns {Promise<object|null>} 확인 시 값, 취소 시 null
 */
export function formModal({ title, icon, tone = "info", intro = "", hint = "", fields, submitLabel = "보내기" }) {
  return new Promise(resolve => {
    const id = "crafter-form-modal";
    document.getElementById(id)?.remove();
    const fieldHtml = fields.map(f => {
      if (f.type === "checkbox") return `<label class="crafter-check"><input type="checkbox" name="${f.name}" ${f.checked ? "checked" : ""}> ${esc(f.label)}</label>`;
      if (f.type === "radio") return `<fieldset class="crafter-radio"><legend>${esc(f.label)}</legend>${f.choices.map((c, i) =>
        `<label><input type="radio" name="${f.name}" value="${esc(c.value)}" ${i === 0 ? "checked" : ""}> ${esc(c.label)}${c.hint ? `<small>${esc(c.hint)}</small>` : ""}</label>`).join("")}</fieldset>`;
      if (f.type === "textarea") return `<label class="crafter-field"><span>${esc(f.label)}</span><textarea name="${f.name}" rows="${f.rows ?? 3}" maxlength="${f.maxlength ?? 1000}" placeholder="${esc(f.placeholder ?? "")}">${esc(f.value ?? "")}</textarea></label>`;
      const extra = f.type === "number" ? `min="${f.min ?? 0}" max="${f.max ?? 999}" step="1"` : `maxlength="120"`;
      return `<label class="crafter-field"><span>${esc(f.label)}</span><input type="${f.type}" name="${f.name}" value="${esc(f.value ?? "")}" ${extra} placeholder="${esc(f.placeholder ?? "")}">${f.suffix ? `<em>${esc(f.suffix)}</em>` : ""}</label>`;
    }).join("");
    const wrap = document.createElement("div");
    wrap.id = id;
    wrap.className = "crafter-center is-dim is-modal";
    wrap.innerHTML = `<form class="crafter-center__panel crafter-form tone-${tone}" role="dialog" aria-modal="true">
      <header><i class="${icon}"></i><h2>${esc(title)}</h2></header>
      ${intro ? `<p class="crafter-form__intro">${esc(intro)}</p>` : ""}
      ${hint ? `<p class="crafter-form__hint">${esc(hint)}</p>` : ""}
      ${fieldHtml}
      <footer><button type="button" data-cancel>취소</button><button type="submit" class="is-primary">${esc(submitLabel)}</button></footer>
    </form>`;
    document.body.append(wrap);
    const form = wrap.querySelector("form");
    const done = value => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(value); };
    const onKey = ev => { if (ev.key === "Escape") done(null); };
    document.addEventListener("keydown", onKey);
    wrap.querySelector("[data-cancel]").addEventListener("click", () => done(null));
    wrap.addEventListener("mousedown", ev => { if (ev.target === wrap) done(null); });
    form.addEventListener("submit", ev => {
      ev.preventDefault();
      const out = {};
      for (const f of fields) {
        const el = form.elements[f.name];
        if (f.type === "checkbox") out[f.name] = el.checked;
        else if (f.type === "number") out[f.name] = Math.max(0, Number(el.value) || 0);
        else out[f.name] = (el.value ?? "").trim();
      }
      done(out);
    });
    (form.querySelector("input:not([type=radio]):not([type=checkbox]), textarea") ?? form.querySelector("button[type=submit]"))?.focus();
  });
}

/**
 * 확인 창: 모듈 전체가 같은 모양을 쓴다 (Foundry 기본 대화상자 대신).
 * @returns {Promise<boolean>}
 */
export async function confirmBox({ title, icon = "fa-solid fa-circle-question", text, hint = "", confirmLabel = "확인", danger = false }) {
  return !!(await formModal({ title, icon, tone: danger ? "danger" : "info", intro: text, hint, fields: [], submitLabel: confirmLabel }));
}

/** 효과음 (코어 기본 알림음) */
export function playSound(src = "sounds/notify.wav", volume = 0.6) {
  try {
    const AH = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
    AH?.play({ src, volume, loop: false }, false);
  } catch (err) { console.warn("crafter-core | 효과음 재생 실패", err); }
}

/** 서버 기준 현재 시각(ms). 클라이언트끼리 시계가 달라도 타이머가 맞는다. */
export function serverNow() {
  return game.time?.serverTime ?? Date.now();
}

export function formatClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 게임 준비(ready) 뒤에 실행. 이미 준비됐으면 바로 실행 */
export function whenReady(fn) {
  if (game.ready) fn();
  else Hooks.once("ready", fn);
}

/** 잠깐만 떠 있다 사라지는 Foundry 알림 (기본 1초) */
export function briefInfo(text, ms = 1000) {
  const n = ui.notifications?.info(text);
  setTimeout(() => {
    try {
      if (typeof ui.notifications?.remove === "function") ui.notifications.remove(n);
      else n?.remove?.();
    } catch { /* 이미 사라짐 */ }
  }, ms);
  return n;
}
