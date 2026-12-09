import { MODULE_ID } from "../constants.mjs";
import { listFeatures, isEnabled, isActive, getFeatureErrors } from "../features/registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";
import { esc, dockSlot, cornerSlot, cleanupDock, whenReady } from "../ui/overlay.mjs";
import { chatInputRoots, chatInput } from "../ui/chat-input.mjs";

/**
 * 자가 진단: 실제 Foundry 화면에서 각 기능이 기대하는 요소·API가 있는지 확인한다.
 * 결과는 표로 보여 주고, 텍스트로 복사해 개발자에게 전달할 수 있다.
 */
const pongs = new Map();
let socketReady = false;
export function initDiagnostics() {
  if (socketReady) return;
  socketReady = true;
  onSocket("diagPing", (p, { senderId, local }) => { if (!local) emitSocket("diagPong", { nonce: p.nonce }, { recipients: [senderId], local: false }); });
  onSocket("diagPong", (p, { senderId }) => { pongs.get(p.nonce)?.add(senderId); });
  captureErrors();
}

/* 진단 파일에 넣을 최근 오류: crafter-core 관련 콘솔 오류와 잡히지 않은 오류 */
const recentErrors = [];
function remember(text) {
  recentErrors.push(`${new Date().toLocaleTimeString("ko-KR")} ${text}`.slice(0, 1200));
  if (recentErrors.length > 40) recentErrors.shift();
}
function captureErrors() {
  const orig = console.error.bind(console);
  console.error = (...args) => {
    try {
      const text = args.map(a => a instanceof Error ? `${a.message}\n${a.stack ?? ""}` : typeof a === "string" ? a : JSON.stringify(a)).join(" ");
      if (/crafter/i.test(text)) remember(text);
    } catch { /* */ }
    orig(...args);
  };
  window.addEventListener("error", ev => { if (/crafter/i.test(`${ev.filename} ${ev.error?.stack}`)) remember(`${ev.message}\n${ev.error?.stack ?? ""}`); });
  window.addEventListener("unhandledrejection", ev => { const r = ev.reason; if (/crafter/i.test(String(r?.stack ?? r))) remember(`(promise) ${r?.message ?? r}\n${r?.stack ?? ""}`); });
}

async function socketCheck() {
  initDiagnostics();
  const others = game.users.filter(u => u.active && u.id !== game.user.id);
  if (!others.length) return { ok: null, detail: "다른 접속자가 없어 확인 못 함 (한 명 더 접속하면 확인돼요)" };
  const nonce = Math.random().toString(36).slice(2);
  pongs.set(nonce, new Set());
  emitSocket("diagPing", { nonce }, { local: false });
  await new Promise(r => setTimeout(r, 2500));
  const got = pongs.get(nonce).size;
  pongs.delete(nonce);
  return { ok: got > 0, detail: `${others.length}명 중 ${got}명 응답` };
}

const has = sel => !!document.querySelector(sel);

export async function runDiagnostics() {
  const r = [];
  const add = (group, name, ok, detail = "") => r.push({ group, name, ok, detail });

  // 환경
  const major = Number(String(game.version ?? game.release?.version ?? "").split(".")[0]);
  add("환경", "Foundry 버전", major >= 13, `${game.version ?? "?"} (대상: v14)`);
  add("환경", "Crafter Core 버전", true, game.modules.get(MODULE_ID)?.version ?? "?");
  add("환경", "게임 시스템", true, `${game.system?.id ?? "?"} ${game.system?.version ?? ""}`);
  add("환경", "내 권한", true, game.user.isGM ? "GM" : "플레이어");
  add("환경", "함께 켜진 모듈", true, `${game.modules.filter(m => m.active).length}개`);

  // 연결
  const s = await socketCheck();
  add("연결", "모듈 소켓 (실시간 기능)", s.ok, s.detail);
  add("연결", "서버 시간 (쉬는시간 타이머)", Number.isFinite(game.time?.serverTime), String(Math.round(game.time?.serverTime ?? NaN)));
  add("연결", "지연 시간 측정 (접속 상태)", Number.isFinite(game.time?.averageLatency), `${Math.round((game.time?.averageLatency ?? NaN) * 2)}ms`);
  add("연결", "접속 중인 GM", game.users.some(u => u.isGM && u.active), "");

  // 화면 요소
  add("화면", "접속자 목록 #players (도크 위치)", has("#players"));
  add("화면", "매크로 바 #hotbar", has("#hotbar"));
  const logo = has("#logo");
  add("화면", "로고 #logo", logo || null, logo ? "" : "이 버전엔 로고가 없어요 (로고 숨기기 기능은 할 일 없음)");
  const roots = chatInputRoots();
  const ci = roots.map(r => chatInput(r)).find(Boolean);
  add("화면", "채팅 입력란", !!ci, ci ? (ci.kind === "prosemirror" ? "v14 ProseMirror 입력란" : "textarea 입력란") : roots.length ? "입력란은 있지만 편집 영역을 못 찾음" : "");
  const gearOn = ["chat-style", "typing-indicator", "custom-commands"].some(isEnabled);
  add("화면", "채팅 설정 버튼 붙음", gearOn ? has(".crafter-chat-gear") : null, gearOn ? "" : "관련 기능 꺼짐");
  add("화면", "입력 중 표시줄 붙음", isEnabled("typing-indicator") ? has(".crafter-typing:not(.is-preview)") : null, isEnabled("typing-indicator") ? "" : "기능 꺼짐");
  add("화면", "도크(카드·기록·접속)", has("#crafter-dock"));
  add("화면", "채팅 메시지 머리줄 .message-header", has(".chat-message .message-header") || !document.querySelector(".chat-message"), document.querySelector(".chat-message") ? "" : "메시지가 없어 확인 못 함");

  // API
  const FP = foundry.applications?.apps?.FilePicker?.implementation;
  add("API", "FilePicker (채팅 이미지 업로드)", !!FP, game.user.can?.("FILES_UPLOAD") ? "업로드 권한 있음" : "업로드 권한 없음 → 이미지를 메시지에 직접 넣어요");
  add("API", "TextEditor.enrichHTML (핸드아웃)", !!(foundry.applications?.ux?.TextEditor?.implementation?.enrichHTML));
  add("API", "ImagePopout (이미지 크게 보기)", !!foundry.applications?.apps?.ImagePopout);
  add("API", "ApplicationV2 (기능 관리 창)", !!foundry.applications?.api?.ApplicationV2);
  add("API", "ChatMessage.applyMode (공개 범위)", typeof ChatMessage.applyMode === "function");
  let flagOk = false;
  try { await game.user.setFlag(MODULE_ID, "diag", Date.now()); await game.user.unsetFlag(MODULE_ID, "diag"); flagOk = true; } catch { /* */ }
  add("API", "내 사용자 플래그 저장 (색상·자리비움)", flagOk, flagOk ? "" : "GM 대리 저장으로 동작해요");
  add("API", "한글 폰트 로드", document.fonts?.check?.("16px 'Noto Sans KR'") ?? null, "인터넷 연결이 없으면 실패할 수 있어요");

  // 기능
  const errs = getFeatureErrors();
  for (const f of listFeatures()) {
    const on = isEnabled(f.id);
    const err = errs.get(f.id);
    add("기능", game.i18n.localize(f.title), err ? false : on ? isActive(f.id) : null, err ? `오류: ${err}` : on ? "켜짐" : "꺼짐");
  }
  return r;
}

export function reportText(results) {
  const mark = ok => ok === true ? "✅" : ok === false ? "❌" : "➖";
  const lines = [`[Crafter Core 진단] ${new Date().toLocaleString("ko-KR")}`];
  let g = "";
  for (const x of results) {
    if (x.group !== g) { g = x.group; lines.push(`\n## ${g}`); }
    lines.push(`${mark(x.ok)} ${x.name}${x.detail ? ` — ${x.detail}` : ""}`);
  }
  return lines.join("\n");
}

/** 개발자에게 줄 진단 파일: 요약 + 모듈 목록 + 기능 상태 + 최근 오류 */
export function downloadReport(results) {
  const mods = game.modules.filter(m => m.active).map(m => `- ${m.id} ${m.version ?? ""}`).join("\n");
  const feats = listFeatures().map(f => `- ${f.id}: ${isEnabled(f.id) ? "켜짐" : "꺼짐"}`).join("\n");
  const text = [reportText(results),
    `\n## 브라우저\n${navigator.userAgent}\n화면 ${window.innerWidth}×${window.innerHeight}`,
    `\n## 켜진 모듈 (${game.modules.filter(m => m.active).length})\n${mods}`,
    `\n## 기능 상태\n${feats}`,
    `\n## 최근 오류 (${recentErrors.length})\n${recentErrors.join("\n\n") || "없음"}`].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  a.download = `crafter-진단-${game.user.name}-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "")}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ═══════════════ 구석 진단 버튼 ═══════════════ */

let last = null;
async function runFromCorner() {
  const btn = document.getElementById("crafter-diag-btn");
  btn?.classList.add("is-busy");
  try { last = await runDiagnostics(); }
  finally { btn?.classList.remove("is-busy"); }
  showSummary(last);
}

function showSummary(results) {
  const id = "crafter-diag-pop";
  document.getElementById(id)?.remove();
  const ok = results.filter(r => r.ok === true).length;
  const bad = results.filter(r => r.ok === false);
  const skip = results.length - ok - bad.length;
  const el = document.createElement("div");
  el.id = id;
  el.className = `crafter-diag-pop ${bad.length ? "has-fail" : "all-ok"}`;
  el.innerHTML = `<header><i class="fa-solid ${bad.length ? "fa-triangle-exclamation" : "fa-circle-check"}"></i>
      <strong>${bad.length ? `문제 ${bad.length}개 발견` : "모두 정상이에요"}</strong>
      <button type="button" data-close aria-label="닫기"><i class="fa-solid fa-xmark"></i></button></header>
    <p class="crafter-diag__summary"><span class="ok">정상 ${ok}</span> · <span class="fail">문제 ${bad.length}</span> · <span class="skip">해당 없음 ${skip}</span>${recentErrors.length ? ` · 최근 오류 ${recentErrors.length}건` : ""}</p>
    ${bad.length ? `<ul class="crafter-diag-pop__list">${bad.map(r => `<li><i class="fa-solid fa-circle-xmark"></i><span><strong>${esc(r.name)}</strong>${r.detail ? `<small>${esc(r.detail)}</small>` : ""}</span></li>`).join("")}</ul>` : ""}
    <p class="crafter-diag-pop__hint">문제가 있으면 진단 파일을 받아 개발자에게 보내 주세요.</p>
    <footer><button type="button" data-again><i class="fa-solid fa-rotate"></i> 다시</button>
      <button type="button" data-copy><i class="fa-solid fa-copy"></i> 복사</button>
      <button type="button" data-file class="is-primary"><i class="fa-solid fa-download"></i> 진단 파일 받기</button></footer>`;
  document.body.append(el);
  el.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.close != null) el.remove();
    else if (b.dataset.again != null) { el.remove(); runFromCorner(); }
    else if (b.dataset.file != null) downloadReport(results);
    else if (b.dataset.copy != null) {
      try { await navigator.clipboard.writeText(reportText(results)); ui.notifications.info("진단 결과를 복사했어요."); }
      catch { ui.notifications.warn("복사가 막혔어요. 진단 파일 받기를 써 주세요."); }
    }
  });
}

export const diagButtonFeature = {
  enable() {
    whenReady(() => {
      if (document.getElementById("crafter-diag-btn")) return;
      const item = document.createElement("div");
      item.className = "crafter-dock__item";
      item.innerHTML = `<button type="button" id="crafter-diag-btn" class="crafter-dock-btn is-icon" data-tooltip="자가 진단" aria-label="자가 진단"><i class="fa-solid fa-stethoscope"></i></button>`;
      cornerSlot().append(item);
      item.querySelector("button").addEventListener("click", runFromCorner);
    });
  },
  disable() {
    document.getElementById("crafter-diag-btn")?.closest(".crafter-dock__item")?.remove();
    document.getElementById("crafter-diag-pop")?.remove();
    cleanupDock();
  }
};
