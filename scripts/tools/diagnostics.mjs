import { MODULE_ID } from "../constants.mjs";
import { listFeatures, isEnabled, isActive, getFeatureErrors } from "../features/registry.mjs";
import { onSocket, emitSocket } from "../net/socket.mjs";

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
  add("화면", "로고 #logo", has("#logo"));
  add("화면", "채팅 입력란", has("textarea#chat-message, .chat-form textarea"));
  add("화면", "채팅 설정 버튼 붙음", has(".crafter-chat-gear"), isEnabled("chat-style") ? "" : "관련 기능 꺼짐");
  add("화면", "입력 중 표시줄 붙음", has(".crafter-typing:not(.is-preview)"), isEnabled("typing-indicator") ? "" : "기능 꺼짐");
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
