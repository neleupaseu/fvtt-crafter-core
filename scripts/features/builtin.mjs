import { registerCategory, registerFeature, cssFeature } from "./registry.mjs";
import { applyTheme, resolveThemeId, themeSettingChoices } from "../api/themes.mjs";
import { getActiveRuleset } from "../api/rulesets.mjs";
import { setupChatPortrait } from "./chat-portrait.mjs";
import { safetyCardsFeature } from "./safety-cards.mjs";
import { connectionFeature } from "./connection.mjs";
import { handoutFeature } from "./handout.mjs";
import { chatImagesFeature } from "./chat-images.mjs";
import { settingsTidyFeature } from "./settings-tidy.mjs";
import { wikiFeature } from "./wiki.mjs";
import { clueBoardFeature } from "./clue-board.mjs";
import { notesFeature, NOTE_STYLES } from "./notes.mjs";
import { autocompleteFeature } from "./autocomplete.mjs";
import { introFeature } from "./intro.mjs";
import { recapFeature } from "./recap.mjs";
import { spotlightFeature } from "./spotlight.mjs";
import { timerFeature } from "./timer.mjs";
import { boardFeature } from "./board/board.mjs";
import "./board/board-furniture.mjs";
import "./board/board-typewriter.mjs";
import "./board/board-decor.mjs";
import "./board/board-mood.mjs";
import "./board/board-stamp.mjs";
import "./board/board-pointer.mjs";
import "./board/board-props.mjs";
import "./board/board-search.mjs";
import "./board/board-cases.mjs";
import "./board/board-dropin.mjs";
import { calculatorFeature } from "./calculator.mjs";
import { canvasInkFeature } from "./canvas-ink.mjs";
import { chatPaletteFeature } from "./chat-palette.mjs";
import { sceneDefaultsFeature } from "./scene-defaults.mjs";
import { diceStatsFeature } from "./dice-stats.mjs";
import { diagButtonFeature } from "../tools/diagnostics.mjs";
import { chatStyleFeature, typingFeature, commandsFeature } from "./chat-tools.mjs";
import { cocoChatFeature } from "./coco-chat/index.mjs";

/** 초상화 모양은 html 속성으로 바꿔서 이미 표시된 메시지에도 바로 반영되게 한다. */
function withShape(base) {
  const set = ctx => { ctx.root.dataset.crafterPortraitShape = ctx.options.shape; };
  return {
    enable(ctx) { base.enable(ctx); set(ctx); },
    update(ctx) { base.update(ctx); set(ctx); },
    disable(ctx) { base.disable(ctx); delete ctx.root.dataset.crafterPortraitShape; }
  };
}

export function registerBuiltinFeatures() {
  registerCategory("korean", "CRAFTER.Category.Korean", 10);
  registerCategory("theme", "CRAFTER.Category.Theme", 20);
  registerCategory("chat", "CRAFTER.Category.Chat", 30);
  registerCategory("session", "CRAFTER.Category.Session", 35);
  registerCategory("records", "CRAFTER.Category.Records", 37);
  registerCategory("layout", "CRAFTER.Category.Layout", 40);
  registerCategory("a11y", "CRAFTER.Category.A11y", 50);
  registerCategory("gm", "CRAFTER.Category.GM", 60);
  registerCategory("help", "CRAFTER.Category.Help", 70);
  registerCategory("etc", "CRAFTER.Category.Etc", 999);

  /* ─────────── 한국어 ─────────── */
  registerFeature({
    id: "korean-font", category: "korean", default: true,
    title: "한국어 폰트",
    description: "화면 글꼴을 Noto Sans KR로 바꿔 한글을 또렷하게 보여 줍니다.",
    options: [{ key: "font", label: "글꼴", type: "select", default: "Noto Sans KR",
      choices: { "Noto Sans KR": "Noto Sans KR (고딕)", "Noto Serif KR": "Noto Serif KR (명조)" } }],
    ...cssFeature("crafter-ko-font", { font: "--crafter-ko-font-family" })
  });

  registerFeature({
    id: "korean-keep-all", category: "korean", default: true,
    title: "어절 단위 줄바꿈",
    description: "줄 끝에서 한국어 단어가 중간에 잘리지 않고 어절 단위로 넘어가게 합니다.",
    ...cssFeature("crafter-keep-all")
  });

  registerFeature({
    id: "korean-typography", category: "korean", default: true,
    title: "한국어 가독성 보정",
    description: "채팅과 저널의 줄 간격과 자간을 한국어 글에 맞게 조정합니다.",
    options: [{ key: "lineHeight", label: "줄 간격", type: "number", default: 1.65, min: 1.2, max: 2.2, step: 0.05 }],
    ...cssFeature("crafter-ko-typo", { lineHeight: "--crafter-ko-line-height" })
  });

  /* ─────────── 테마 ─────────── */
  const applyCurrentTheme = ({ options }) => {
    const id = resolveThemeId(options.theme, getActiveRuleset());
    applyTheme(id);
    const root = document.documentElement;
    root.classList.toggle("crafter-themed", id !== "none" && options.foundryUI !== false);
    root.classList.toggle("crafter-glass", !!options.glass);
    root.style.setProperty("--crafter-glass-blur", `${options.blur}px`);
    root.style.setProperty("--crafter-glass-alpha", String(options.opacity));
  };
  registerFeature({
    id: "theme", category: "theme", default: true,
    title: "화면 테마",
    description: "Crafter 화면 전체(도크, 카드, 창)와 Foundry 창·채팅의 색, 모서리, 글꼴을 한 벌로 맞춥니다. '자동'이면 룰 모듈의 분위기 테마를 따라요. 도구 탭 > 테마 편집기에서 직접 만들고 내보내고 불러올 수 있어요.",
    options: [
      { key: "theme", label: "테마", type: "select", default: "auto", choices: () => themeSettingChoices() },
      { key: "foundryUI", label: "Foundry 창·채팅도 꾸미기", type: "boolean", default: true,
        hint: "끄면 Crafter 화면에만 테마를 쓰고 Foundry 기본 창은 그대로 둬요. 다른 UI 모듈과 겹칠 때 끄세요." },
      { key: "glass", label: "유리 질감 (반투명 + 흐림)", type: "boolean", default: false,
        hint: "저사양 PC에서는 느려질 수 있어요." },
      { key: "blur", label: "흐림 강도 (px)", type: "number", default: 10, min: 0, max: 30, step: 1 },
      { key: "opacity", label: "창 불투명도", type: "number", default: 0.82, min: 0.5, max: 1, step: 0.02 }
    ],
    source: "A Clean Modern UI(MIT)의 유리 질감 아이디어 참고, 코드는 새로 작성",
    enable: applyCurrentTheme,
    update: applyCurrentTheme,
    disable() {
      applyTheme("none");
      document.documentElement.classList.remove("crafter-glass");
    }
  });

  /* ─────────── 채팅 ─────────── */
  registerFeature({
    id: "chat-portrait", category: "chat", scope: "world", default: true,
    title: "채팅 초상화",
    description: "채팅 메시지 옆에 말한 캐릭터의 초상화(또는 토큰, 플레이어 아바타)를 보여 줍니다.",
    options: [
      { key: "source", label: "이미지", type: "select", default: "actor",
        choices: { actor: "캐릭터 초상화", token: "토큰 이미지" },
        hint: "이미지 종류는 새로 올라오는 메시지부터 적용돼요." },
      { key: "shape", label: "모양", type: "select", default: "rounded",
        choices: { circle: "원형", rounded: "둥근 사각형", square: "사각형" } },
      { key: "size", label: "크기 (px)", type: "number", default: 40, min: 24, max: 96, step: 4 },
      { key: "userAvatar", label: "캐릭터가 없으면 플레이어 아바타 표시", type: "boolean", default: true }
    ],
    source: "Chat Portrait 아이디어 참고, v14 API로 새로 작성",
    setup: setupChatPortrait,
    ...withShape(cssFeature("crafter-chat-portrait", { size: "--crafter-portrait-size-px" }))
  });

  registerFeature({
    id: "coco-chat", category: "chat", scope: "world", default: true,
    title: "코코포리아식 채팅",
    description: "채팅을 코코포리아처럼 바꿔요. 메시지는 왼쪽 프사 + 이름·시간 한 줄, 주사위는 한 줄 결과(누르면 자세히), 채팅 탭(추가·삭제·이름 바꾸기, 안 읽은 수), 프사를 눌러 내 캐릭터 고르기·이름 직접 입력, GM 메시지 배경색을 써요. 귓속말은 채팅 대신 왼쪽 아래 말풍선 단추의 귓속말 창에서 주고받고, 오면 알림이 떠요. 공개 범위 고르기는 없어지고 항상 공개로 보내요(/gr 같은 명령어는 그대로 돼요).",
    options: [{ key: "toast", label: "귓속말이 오면 왼쪽 아래 알림 띄우기", type: "boolean", default: true }],
    source: "코코포리아 채팅 화면 참고, v14용으로 새로 작성",
    ...cocoChatFeature
  });

  registerFeature({
    id: "chat-style", category: "chat", scope: "world", default: true,
    title: "채팅 이름·글자 색상",
    description: "채팅 입력란 옆 팔레트 버튼에서 각자 캐릭터 이름 색과 채팅 글자 색을 정할 수 있어요. 헥스 코드, 팔레트, 차분한 프리셋 색을 지원하고 모두에게 똑같이 보여요.",
    options: [
      { key: "applyName", label: "이름 색 적용", type: "boolean", default: true },
      { key: "applyText", label: "글자 색 적용", type: "boolean", default: true }
    ],
    ...chatStyleFeature
  });

  registerFeature({
    id: "chat-images", category: "chat", scope: "world", default: true,
    title: "채팅 이미지",
    description: "채팅 입력란에 이미지를 붙여넣거나 끌어다 놓아 보내요. 여러 장이어도 '채팅에 올리기 / 화면에 띄우기'를 한 번만 골라요. 채팅 속 이미지 링크도 그림으로 보여 줘요.",
    options: [{ key: "ask", label: "보낼 곳 묻기 (끄면 항상 채팅에 올림)", type: "boolean", default: true }],
    source: "Chat Images 아이디어 참고, v14용으로 새로 작성",
    ...chatImagesFeature
  });

  registerFeature({
    id: "typing-indicator", category: "chat", scope: "world", default: true,
    title: "입력 중 표시",
    description: "누가 채팅을 입력하고 있으면 입력란 위에 표시해요. 혼자면 그 사람이 정한 묘사 문구, 두 명이면 두 닉네임, 세 명 이상이면 '여러 사람들이 입력 중'으로 보여요.",
    ...typingFeature
  });

  registerFeature({
    id: "custom-commands", category: "chat", default: true,
    title: "나만의 명령어",
    description: "기본 명령어를 내가 정한 별칭으로 쓸 수 있어요. 예: /ㄱ → /roll, /비밀 → /gmroll. 나에게만 적용돼요.",
    ...commandsFeature
  });

  registerFeature({
    id: "chat-palette", category: "chat", scope: "world", default: true,
    title: "채팅 팔레트",
    description: "코코포리아처럼 캐릭터마다 판정 줄을 줄바꿈으로 적어 두고 누르면 바로 굴려요. 예: 1d100<={회피} 회피, 2d6+3 피해, //회피=50 변수. {이름}에는 캐릭터 값이 들어가고, 성공·실패는 룰 프로필 기준으로 판정해요. CoC 전용 문법(CC 등)은 CoC 모듈에서 더해져요. 채팅 버튼 줄, 도구 메뉴, Alt+P로 열어요.",
    ...chatPaletteFeature
  });

  registerFeature({
    id: "command-autocomplete", category: "chat", default: true,
    title: "명령어 자동완성",
    description: "채팅에 /를 치면 기본 명령어와 나만의 명령어 후보가 떠요. ↑↓로 고르고 Tab으로 채워요.",
    ...autocompleteFeature
  });

  /* ─────────── 기록 ─────────── */
  registerFeature({
    id: "clue-board", category: "records", scope: "world", default: false,
    title: "단서 보드 (예전 방식)",
    description: "'발견한 단서 / 미해결 질문 / 해결됨' 세 칸 칸반이에요. 수사 보드로 합쳐지는 중이라 새 월드에서는 꺼져 있어요. GM은 단서 보드 창의 '수사 보드로 옮기기'로 단서를 보드 메모(미해결은 ? 도장, 해결됨은 O 도장)로 옮길 수 있어요. 도크 '기록' 버튼에서 열어요.",
    options: [{ key: "playersEdit", label: "플레이어도 카드 추가·이동", type: "boolean", default: true }],
    source: "Forien's Quest Log 아이디어를 탐사형에 맞게 재구성",
    ...clueBoardFeature
  });

  registerFeature({
    id: "wiki", category: "records", scope: "world", default: true,
    title: "위키",
    description: "인물·장소·용어를 적어 두는 사전이에요. 등재된 이름이나 별칭이 채팅에 나오면 링크가 걸리고, 마우스를 올리면 요약이, 누르면 위키가 열려요.",
    options: [
      { key: "playersEdit", label: "플레이어도 항목 작성·편집", type: "boolean", default: false },
      { key: "chatLinks", label: "채팅 자동 링크", type: "boolean", default: true }
    ],
    ...wikiFeature
  });

  registerFeature({
    id: "notes", category: "records", default: true,
    title: "개인 메모장",
    description: "나만 보는 메모를 여러 장 띄워 두고 화면 어디든 옮겨요. 메모마다 메모장, 포스트잇, 창 스타일을 고를 수 있어요.",
    options: [{ key: "defaultStyle", label: "새 메모 기본 스타일", type: "select", default: "postit", choices: NOTE_STYLES }],
    ...notesFeature
  });

  registerFeature({
    id: "dice-stats", category: "records", scope: "world", default: true,
    title: "주사위 통계",
    description: "채팅에 올라온 굴림을 모아 사람별 통계와 '오늘의 행운아'를 보여 줘요. 주사위별 평균, 결과 구간(대성공·대실패 등) 횟수, 분포를 볼 수 있어요. 판정 기준은 룰 프로필(도구 탭)을 따라요. '기록' 버튼에서 열어요. 블라인드 굴림은 세지 않아요.",
    options: [
      { key: "playersView", label: "플레이어도 보기", type: "boolean", default: true }
    ],
    ...diceStatsFeature
  });

  /* ─────────── 세션 진행 ─────────── */
  registerFeature({
    id: "handout-share", category: "session", scope: "world", default: true,
    title: "핸드아웃 빠른 공개",
    description: "저널·이미지를 버튼 하나로 원하는 사람에게 바로 보여 줘요. 저널·저널 페이지·이미지 창 위쪽의 '빠른 공개' 버튼(또는 저널 목록 우클릭)으로 전체, 특정 플레이어 여럿, 태그 묶음을 골라요. 직접 닫기 또는 몇 초 뒤 자동 닫기를 고를 수 있어요.",
    ...handoutFeature
  });

  registerFeature({
    id: "safety-cards", category: "session", scope: "world", default: true,
    title: "안전·진행 카드",
    description: "도크 '진행' 버튼으로 X카드·자리비움·쉬는시간을 내요. X카드는 익명으로 전체 또는 GM에게만, 자리비움은 사유·예상 시간과 복귀 버튼, 쉬는시간은 요청과 GM 공지(일시정지·타이머)를 지원해요.",
    options: [
      { key: "xAutoClose", label: "X카드 자동 닫힘 (초)", type: "number", default: 0, min: 0, max: 60, step: 5,
        hint: "0이면 각자 확인을 눌러 닫아요." },
      { key: "sound", label: "알림음", type: "boolean", default: true }
    ],
    ...safetyCardsFeature
  });

  registerFeature({
    id: "connection-status", category: "session", scope: "world", default: true,
    title: "접속 상태 표시",
    description: "화면 오른쪽 위에 내 지연 시간(ms)과 접속 인원을 색으로 보여 줘요. 마우스를 올리면 모두의 상태가 보여요. 초록 100ms 미만, 노랑 250ms 미만, 빨강 그 이상.",
    options: [
      { key: "notifyGM", label: "접속·끊김을 GM에게 알림", type: "boolean", default: true },
      { key: "sound", label: "끊김 알림음", type: "boolean", default: false }
    ],
    ...connectionFeature
  });

  registerFeature({
    id: "recap", category: "session", scope: "world", default: true,
    title: "지난 이야기",
    description: "도크 '진행' 메뉴에서 줄거리를 입력하면 모두의 화면에 영화 크레딧처럼 문단씩 떠올랐다 사라져요. 속도 조절, BGM 자동 재생. 보상을 켜면 재생한 플레이어가 룰 프로필에 정한 어드밴티지(예: 🎲 보너스 주사위, ✨ 영감)를 받아요.",
    options: [
      { key: "speed", label: "기본 속도", type: "select", default: "normal", choices: { slow: "느리게", normal: "보통", fast: "빠르게" } },
      { key: "bgm", label: "BGM 파일 경로", type: "string", default: "", hint: "비우면 음악 없이 재생해요. 예: music/recap.ogg (Foundry 데이터 폴더 기준)" },
      { key: "bgmVolume", label: "BGM 음량 (%)", type: "number", default: 60, min: 0, max: 100, step: 5 },
      { key: "rewardEnabled", label: "재생 보상 (어드밴티지) 주기", type: "boolean", default: false,
        hint: "보상 이름·아이콘·개수는 룰마다 달라서 도구 탭 > 룰 프로필에서 정해요." },
      { key: "rewardCooldown", label: "보상 간격 (시간)", type: "number", default: 6, min: 0, max: 72, step: 1,
        hint: "한 번 보상하면 이 시간 동안은 다시 주지 않아요. 0이면 재생할 때마다 줘요. 진행 > 어드밴티지에서 초기화할 수 있어요." }
    ],
    ...recapFeature
  });

  registerFeature({
    id: "spotlight", category: "session", scope: "world", default: true,
    title: "캐릭터 강조 (연출)",
    description: "보이스로 대사할 때 내 캐릭터 그림을 비주얼 노벨처럼 크게 띄우고 배경을 살짝 어둡게 해요. 도크 '연출' 버튼, 내 토큰 Alt+클릭, Alt+V로 켜고 끕니다. 최대 3명까지, 가장 최근 사람이 앞에 서요.",
    options: [
      { key: "dim", label: "배경 어둡기 (%)", type: "number", default: 45, min: 0, max: 85, step: 5 },
      { key: "side", label: "먼저 설 자리", type: "select", default: "left", choices: { left: "왼쪽", right: "오른쪽", center: "가운데" } },
      { key: "nameplate", label: "이름표 보이기", type: "boolean", default: true },
      { key: "useToken", label: "초상화 대신 토큰 그림 쓰기", type: "boolean", default: false, hint: "배경이 투명한 토큰 그림이 더 자연스러울 때 켜세요." },
      { key: "autoHide", label: "자동으로 내리기 (초)", type: "number", default: 0, min: 0, max: 120, step: 5, hint: "0이면 직접 내릴 때까지 떠 있어요." }
    ],
    ...spotlightFeature
  });

  registerFeature({
    id: "timer", category: "session", scope: "world", default: true,
    title: "타이머",
    description: "도크 '도구' 버튼에서 카운트다운 타이머를 시작해요. 모두에게 보이는 타이머와 나만 보는 타이머가 있고, 진행 중인 타이머는 도크 위에 작게 떠요. 시간이 다 되면 소리와 알림이 나와요.",
    options: [
      { key: "playersShared", label: "플레이어도 모두에게 보이는 타이머 시작", type: "boolean", default: true },
      { key: "sound", label: "끝날 때 소리", type: "boolean", default: true }
    ],
    ...timerFeature
  });

  registerFeature({
    id: "board", category: "session", scope: "world", default: true,
    title: "수사 보드",
    description: "모두가 함께 쓰는 코르크 보드예요. 도크 '수사 보드' 버튼(Alt+B)으로 각자 언제든 열고, 메모·서류·사진·지도·핸드아웃을 붙이고 압정과 실로 이어요. 다른 사람이 카드를 옮기거나 실을 긋는 모습이 바로 보여요. 책상 위 서류 더미, 이름표를 붙인 서류 캐비닛, 양식 서류를 만드는 타자기가 있어요. 창 밖으로 꺼내 따로 띄울 수 있어요.",
    options: [{ key: "art", label: "그림 모드", type: "select", default: "art",
      choices: { art: "그림 에셋 (만화풍 일러스트)", vector: "벡터 (깔끔한 기본 그림)" },
      hint: "방·가구·소품을 그림 파일로 그릴지, 코드로 그린 단순한 그림으로 그릴지 골라요. 모두에게 같이 적용돼요." }],
    ...boardFeature
  });

  registerFeature({
    id: "calculator", category: "session", default: true,
    title: "계산기",
    description: "도크 '도구' 버튼에서 여는 작은 계산기예요. 테마 색을 따르고, 키보드로도 입력할 수 있어요. 최근 계산 5개를 눌러 다시 쓸 수 있어요.",
    ...calculatorFeature
  });

  registerFeature({
    id: "canvasInk", category: "session", scope: "world", default: true,
    title: "메인 화면 그리기·포인터·그림 놓기",
    description: "도크 '도구' 메뉴의 '그리기'·'포인터'로 지금 장면 위에 마커로 긋거나 불빛·레이저로 가리켜요. 선은 장면마다 따로 저장되고 모두에게 보여요. 수사 보드의 그림과는 따로 저장돼서, 한쪽을 지워도 다른 쪽은 그대로예요. 그림 파일을 장면에 끌어다 놓으면 GM은 그 자리에 이미지 타일로 붙고, 플레이어는 채팅·핸드아웃으로 보낼 수 있어요.",
    ...canvasInkFeature
  });

  registerFeature({
    id: "scene-defaults", category: "gm", scope: "world", default: true,
    title: "장면 기본값 (GM)",
    description: "잘 맞춰 둔 장면의 격자·여백·시야·조명·처음 화면 위치 등을 저장해 두면 새 장면에 자동으로 들어가요. 장면 목록 우클릭 메뉴나 기능 관리 > 도구 탭 > 바로 가기에서 저장해요. 복제하거나 가져온 장면은 건드리지 않아요.",
    ...sceneDefaultsFeature
  });

  /* ─────────── 화면 정리 ─────────── */
  registerFeature({
    id: "autohide-hotbar", category: "layout",
    title: "매크로 바 자동 숨김",
    description: "아래쪽 매크로 바를 평소엔 숨기고, 마우스를 가까이 가져가면 보여 줍니다.",
    source: "Minimal UI(MIT) 아이디어 참고",
    ...cssFeature("crafter-autohide-hotbar")
  });

  registerFeature({
    id: "collapse-players", category: "layout",
    title: "접속자 목록 접기",
    description: "왼쪽 아래 접속자 목록을 작게 줄여 두고, 마우스를 올리면 펼칩니다.",
    source: "Minimal UI(MIT) 아이디어 참고",
    ...cssFeature("crafter-collapse-players")
  });

  registerFeature({
    id: "settings-tidy", category: "layout", default: true,
    title: "설정 창 정리",
    description: "설정 창 맨 위에 모든 분류를 한 번에 찾는 검색창을 붙여요. 모듈 관리 창에서는 켜진 모듈 목록을 파일로 내보내거나 불러올 수 있어요. 룰별 월드를 새로 만들 때 편해요.",
    source: "Tidy UI Game Settings 아이디어 참고",
    ...settingsTidyFeature
  });


  /* ─────────── 접근성 ─────────── */
  registerFeature({
    id: "focus-ring", category: "a11y", default: true,
    title: "키보드 포커스 강조",
    description: "Tab 키로 이동할 때 지금 선택된 버튼과 입력칸을 뚜렷한 테두리로 표시합니다.",
    ...cssFeature("crafter-focus-ring")
  });

  registerFeature({
    id: "reduce-motion", category: "a11y",
    title: "움직임 줄이기",
    description: "창 열림, 펼침 같은 화면 애니메이션을 줄여 어지러움과 부하를 덜어 줍니다.",
    ...cssFeature("crafter-reduce-motion")
  });

  registerFeature({
    id: "intro", category: "help", default: true,
    title: "처음 사용자 튜토리얼",
    description: "처음 접속한 사람에게 켜진 기능의 버튼을 하나씩 비추며 쓰는 법을 알려 줘요. 화면 오른쪽 위 ? 버튼으로 언제든 다시 볼 수 있어요.",
    ...introFeature
  });

  registerFeature({
    id: "diag-button", category: "help", default: false,
    title: "자가 진단 버튼",
    description: "화면 오른쪽 위에 청진기 버튼을 달아요. 누르면 바로 진단하고 결과를 요약해 보여 주며, 개발자에게 보낼 진단 파일(.txt)을 받을 수 있어요. 버튼 없이도 기능 관리 > 도구 탭에서 진단할 수 있어요.",
    ...diagButtonFeature
  });
}
