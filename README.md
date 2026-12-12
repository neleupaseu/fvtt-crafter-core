# neleupaseu's Crafter Core Essential

룰과 무관하게 쓰는 **공통 기본 틀** 모듈입니다. Foundry VTT v13~v14 대상(v14.371 기준으로 작성).
각 룰 스레드(크툴루의 부름 7판, Triangle Agency 등)의 특수 모듈은 이 코어 위에 얹습니다.

- 모든 기능은 **기능 관리 창**에서 설명과 함께 보이고, 하나씩 켜고 끌 수 있습니다.
- 화면 문구는 한국어, 코드는 전부 v14 API로 새로 작성했습니다. 아이디어를 참고한 외부 모듈은 기능 카드 아래에 출처를 적었습니다.

## 설치

Foundry 첫 화면 **Add-on Modules > Install Module** 아래 **Manifest URL**에 붙여 넣고 Install:

```
https://raw.githubusercontent.com/neleupaseu/fvtt-crafter-core/main/module.json
```

설치 뒤 월드에 들어가 **설정 > 모듈 관리**에서 `neleupaseu's Crafter Core Essential`을 켭니다. 처음 접속하면 튜토리얼이 자동으로 시작됩니다.
업데이트는 Add-on Modules 탭의 업데이트 버튼으로 받습니다. 위키·단서·설정 같은 데이터는 월드에 저장되어 있어 사라지지 않습니다.

## 처음 켠 뒤 확인할 것

1. 기능 관리 창에서 **자가 진단 버튼**을 켜면 화면 오른쪽 위에 청진기 아이콘이 생깁니다. 누르면 바로 진단합니다. 문제가 있으면 **진단 파일 받기**로 받은 `.txt` 파일을 개발 스레드에 올려 주세요.
2. **Ctrl+Shift+K**(또는 설정 > 모듈 설정 > Crafter 기능 관리 열기)로 기능 관리 창을 열어 필요 없는 기능을 끕니다.
3. 도구 탭 > **룰 프로필**에서 판정 기준과 지난 이야기 보상을 룰에 맞게 확인합니다.
4. 플레이어들과 같은 개인 설정을 쓰고 싶으면 도구 탭 > **플레이어 기본값** 또는 **프리셋 공유**를 씁니다.

## 기능 목록

**개인** 배지는 각자 자기 화면에만 적용(누구나 변경), **월드** 배지는 GM이 정하면 모두에게 적용(GM만 변경)됩니다.

| 분류 | 기능 | 범위 | 기본 | 한 줄 설명 |
|---|---|---|---|---|
| 한국어 | 한국어 폰트 | 개인 | 켜짐 | Foundry 화면 글꼴을 Noto Sans/Serif KR로 |
| 한국어 | 어절 단위 줄바꿈 | 개인 | 켜짐 | 단어 중간에서 줄이 끊기지 않게 |
| 한국어 | 한국어 가독성 보정 | 개인 | 켜짐 | 줄 간격·자간 보정 |
| 테마 | 화면 테마 | 개인 | 켜짐 | 기본 4종 + 직접 만든 테마(저장·고치기·지우기·공유). Foundry 창까지 꾸밀지 선택 |
| 채팅 | 코코포리아식 채팅 | 월드 | 켜짐 | 프사+이름 한 줄 메시지, 한 줄 주사위, 채팅 탭, 이름 직접 입력, GM 배경색, 귓속말 창·알림 |
| 채팅 | 채팅 초상화 | 월드 | 켜짐 | 메시지 옆에 캐릭터 초상화 |
| 채팅 | 채팅 이미지 | 월드 | 켜짐 | 그림 붙여넣기 → 이름·크기를 정해 채팅 또는 모두의 화면에 띄우기. GIF 지원 |
| 채팅 | 채팅 이름·글자 색상 | 월드 | 켜짐 | 사람별 이름·글자 색 |
| 채팅 | 입력 중 표시 | 월드 | 켜짐 | 누가 입력 중인지, 개인 문구 |
| 채팅 | 채팅 팔레트 | 월드 | 켜짐 | 자주 쓰는 명령·문구 모음 (Alt+P) |
| 채팅 | 나만의 명령어 / 명령어 자동완성 | 개인 | 켜짐 | `/ㄱ` → `/roll 1d100` 같은 별칭, `/` 후보 목록 |
| 기록 | 위키 | 월드 | 켜짐 | 용어 사전(채팅 자동 링크·요약) |
| 기록 | 단서 보드 (옛 방식) | 월드 | 꺼짐 | 단서 카드 목록. 새 월드는 수사 보드를 권장 |
| 기록 | 개인 메모장 | 개인 | 켜짐 | 화면 어디든 붙이는 메모 (메모장·포스트잇·창) |
| 기록 | 주사위 통계 | 월드 | 켜짐 | 사람별 평균·결과 구간 횟수·분포, 오늘의 행운아 |
| 세션 진행 | 수사 보드 | 월드 | 켜짐 | 함께 쓰는 코르크 보드 (Alt+B). 아래 '수사 보드' 참고 |
| 세션 진행 | 장면 그리기·포인터 | 월드 | 켜짐 | 메인 화면(장면) 위에 펜·지우개·불빛 포인터. 그림 끌어다 놓기·붙여넣기 |
| 세션 진행 | 핸드아웃 빠른 공개 | 월드 | 켜짐 | 저널·이미지를 전체/특정인/태그에게 바로 보여 주기 |
| 세션 진행 | 안전·진행 카드 | 월드 | 켜짐 | X카드, 자리비움, 쉬는시간 |
| 세션 진행 | 지난 이야기 | 월드 | 켜짐 | 줄거리를 영화 크레딧처럼 재생, BGM, 어드밴티지 보상 |
| 세션 진행 | 캐릭터 강조 (연출) | 월드 | 켜짐 | 내 캐릭터를 비주얼 노벨처럼 크게 띄우기 |
| 세션 진행 | 타이머 / 계산기 | 월드 / 개인 | 켜짐 | 모두 또는 나만 보는 카운트다운, 작은 계산기 |
| 세션 진행 | 접속 상태 표시 | 월드 | 켜짐 | 지연 시간·접속 인원, GM 접속·끊김 알림 |
| GM | 장면 기본값 | 월드 | 켜짐 | 맞춰 둔 장면 설정을 새 장면에 자동으로 |
| 화면 정리 | 설정 창 정리 | 개인 | 켜짐 | 설정 전체 검색, 켜진 모듈 목록 내보내기·불러오기 |
| 화면 정리 | 매크로 바 자동 숨김 / 접속자 목록 접기 / 로고 숨기기 | 개인 | 꺼짐 | 플레이어에게 한꺼번에 켜 주려면 도구 탭 > 플레이어 기본값 |
| 접근성 | 키보드 포커스 강조 | 개인 | 켜짐 | |
| 접근성 | 움직임 줄이기 | 개인 | 꺼짐 | 애니메이션 최소화 |
| 도움말 | 처음 사용자 튜토리얼 | 개인 | 켜짐 | 버튼을 하나씩 비추며 안내, ? 버튼으로 다시 보기 |
| 도움말 | 자가 진단 버튼 | 개인 | 꺼짐 | 바로 진단하고 진단 파일 받기 |

### 수사 보드

도크 **수사 보드** 버튼이나 **Alt+B**로 엽니다. 모두가 같은 보드를 보고 함께 고칩니다.

- **카드**: 메모지·서류(타자기)·사진·지도·핸드아웃·PDF. 그림·PDF는 보드에 끌어다 놓거나, 마우스를 보드에 두고 Ctrl+V, 또는 '사진·지도' 창의 '내 컴퓨터에서 파일 고르기'로 넣습니다.
- **카드 다루기**: 아래 모서리를 끌어 크기 조절, 우클릭 메뉴로 뒤집기·테두리 없애기·덧붙인 종이 보기 등. 압정끼리 실로 잇고, 우클릭한 채 실을 긋고 지나가면 끊깁니다.
- **도구**: 펜·분필·지우개, 도장(세모 안 글자 등), 꼬리표, 불빛 포인터, 소품, 찾기. 도구는 한 번에 하나만 켜지고 Esc로 끕니다.
- **서랍·파일철**: 카드를 서랍에 넣어 두고, 파일철에 종이를 덧붙여 정리합니다.
- **보드 여러 개**: 사건별 보드를 고르고 추가합니다. GM이 '플레이어도 보드 고르기·추가 허용'을 켜면 플레이어도 할 수 있습니다.
- **분위기**: 바탕 분위기(누아르·오컬트 등)와 그림 모드/깔끔한 모드.
- **되돌리기**: Ctrl+Z, 지운 카드는 7일 동안 휴지통에. 보드 메뉴에서 내보내기·전체 백업.

### 코코포리아식 채팅

- **메시지**: 왼쪽 프사, 오른쪽 "이름 · 시간"과 본문. 주사위는 `(1D100<=50) ＞ 79 ＞ 실패`처럼 한 줄로 나오고, 누르면 원래 상세가 펼쳐집니다. GM만·블라인드 굴림은 이름 옆에 표시가 붙습니다.
- **입력란**: 프사를 누르면 내 캐릭터 목록(장면에 꺼내져 있으면 '활성화 상태')에서 고릅니다. 이름 칸에 직접 쓰면 캐릭터가 없어도 그 이름으로 보내고, 캐릭터 이름과 같으면 그 캐릭터로 보냅니다. 공개 범위 고르기는 없고 항상 공개로 보냅니다(`/gr` 등 명령어는 그대로).
- **GM 배경색**: 입력란의 색 단추로 다음 메시지 하나에 배경색을 넣습니다.
- **채팅 탭**: 입력란 위 `메인 · ＋`. 더블클릭으로 이름 바꾸기, 우클릭으로 순서·알림 끄기·삭제. 안 읽은 메시지는 숫자로 표시됩니다.
- **귓속말**: 채팅에 나오지 않고 왼쪽 아래 말풍선 단추의 귓속말 창에서만 주고받습니다. 귓속말이 오면 왼쪽 아래에 알림이 뜹니다.
- **사이드바를 접으면** 새 메시지와 입력란이 화면 오른쪽 끝에 사이드바와 같은 폭으로 붙습니다.

### 메인 화면 그림 넣기

수사 보드가 아닌 메인 화면(장면)에 그림을 끌어다 놓거나 마우스를 올리고 Ctrl+V를 누르면, GM은 장면 타일로 붙이고 플레이어는 채팅 이미지 창이 열립니다.
Foundry를 **관리자 권한**으로 실행하면 Windows가 탐색기에서 끌어다 놓기를 막습니다(금지 표시 커서). 이때는 붙여넣기를 쓰거나 관리자 권한 없이 실행하세요.
문제를 살펴볼 때는 콘솔(F12)에 `localStorage.setItem("crafter-core.debug","1")`을 넣고 새로고침하면 끌기·붙여넣기 기록이 남습니다(끌 때는 `"0"`).

### 화면 왼쪽 아래 도크

`진행` · `기록` · `연출` · `수사 보드` · `도구` · (어드밴티지 보유 칩)

- **진행**: X카드(익명, 전체 또는 GM에게만) / 자리비움(사유·시간, 복귀 버튼) / 쉬는시간(요청, GM 공지 시 일시정지와 타이머) / 지난 이야기 / (GM) 어드밴티지 현황
- **기록**: 위키 / 메모 / 주사위 통계 (단서 보드를 켰다면 단서 보드)
- **연출**: 내 캐릭터(또는 선택한 토큰)를 화면에 크게 띄움. 토큰 **Alt+클릭**, **Alt+V**로도 켜고 끔. 최대 3명, 가장 최근 사람이 앞
- **도구**: 타이머 / 계산기 / 채팅 팔레트 / 장면 그리기 / 장면 포인터

화면 오른쪽 위에는 `?` 튜토리얼 버튼과 (켰다면) 청진기 자가 진단 버튼이 있습니다.

### 지난 이야기와 어드밴티지

진행 > 지난 이야기에 줄거리를 쓰면 빈 줄 기준 문단마다 크레딧처럼 떠올랐다 사라집니다. 속도는 느리게/보통/빠르게.
GM이 지난 이야기 옵션에서 **BGM 파일 경로**를 넣으면 자동 재생됩니다.
**재생 보상**을 켜면 재생한 플레이어가 룰 프로필에 정한 어드밴티지(예: 🎲 보너스 주사위 +1)를 받고, 도크의 칩을 눌러 사용하면 채팅에 기록이 남습니다. 보상 간격(기본 6시간)으로 한 세션에 한 번만 주게 할 수 있습니다.

### 기능 관리 창 > 도구 탭

| 도구 | 내용 |
|---|---|
| 테마·스타일 | 테마 편집기: 색 13종, 모서리, 그림자, 화면 크기, 글꼴. 실시간 미리보기, 내 테마 저장, (GM) 공유, 파일 내보내기·불러오기 |
| 룰 프로필 | 주사위별 좋은 방향, 결과 구간(대성공·대실패 등), 지난 이야기 보상. 기본: 범용, CoC 7판, D&D 5판, 룰 모듈 제공분 |
| 자가 진단 | 실행, 결과 복사, 진단 파일 받기 |
| 데이터 백업 | 항목별(위키, 단서, 태그, 룰 프로필, 테마, 프리셋, 어드밴티지, 주사위 통계, 룰 모듈 설정 등) 저장과 선택 복원 |
| 플레이어 기본값 (GM) | GM의 개인 설정을 플레이어 기본값으로 배포 |
| 플레이어 태그 (GM) | 핸드아웃 공개용 태그 묶음 |
| 채팅 로그 내보내기 | HTML(초상화·이미지 포함)/마크다운/텍스트 |
| 튜토리얼 | 다시 보기 |

기능 탭 위쪽 **프리셋**: 가볍게/기본/모두 켜기, 내 프리셋 저장, (GM) 공유 프리셋 저장과 📢 모두에게 추천(플레이어 화면에 [적용] 버튼 알림), 파일 내보내기·불러오기(다른 월드로 옮길 때).

## 단축키

| 키 | 동작 |
|---|---|
| Ctrl+Shift+K | 기능 관리 창 |
| Alt+V | 캐릭터 강조 켜기/끄기 |
| Alt+B | 수사 보드 열기·닫기 |
| Alt+P | 채팅 팔레트 열기 |
| Ctrl+V (보드·장면 위) | 클립보드 그림 붙이기 |
| Esc | 켜진 그리기·포인터 도구 끄기 |
| 토큰 Alt+클릭 | 그 캐릭터 강조 켜기/끄기 |

설정 > 조작 설정(Configure Controls)에서 바꿀 수 있습니다.

## 룰 모듈 만드는 법

`examples/crafter-example-ruleset`을 복사해서 시작하면 됩니다. 이 예시 폴더는 코어 안에 들어 있는 동안에는 Foundry가 읽지 않습니다.

```js
// module.json 의 relationships.requires 에 crafter-core 추가

Hooks.once("crafterCore.ready", api => {
  api.registerRuleset({
    id: "coc7",
    label: "크툴루의 부름 7판",
    systems: ["CoC7"],                 // 이 시스템에서 자동 활성화
    theme: "coc-sepia",                // 테마가 '자동'일 때 쓸 테마
    profile: {                         // 룰 프로필: 주사위 통계 판정 기준 + 지난 이야기 보상
      label: "CoC 7판",
      dice: [{ faces: 100, label: "판정", dir: "low", outcomes: [
        { label: "대성공", min: 1, max: 1, tone: "good" },
        { label: "대실패", min: 96, max: 100, tone: "bad" }] }],
      reward: { icon: "🎲", label: "보너스 주사위", amount: 1, note: "다음 판정 하나에 보너스 주사위 1개" }
    },
    async resolveCheck(req) {
      const roll = await new Roll("1d100").evaluate();
      return { roll, total: roll.total, outcome: "success", outcomeLabel: "보통 성공" };
    }
  });

  // 어드밴티지를 실제 룰 효과로 연결
  Hooks.on(api.ADVANTAGE_HOOK, ({ userId, delta, total, reason }) => { /* reason: recap | use | gm */ });
});
```

룰 전용 테마는 토큰 값만 넘기면 됩니다. 빠진 값은 기본 다크로 채워집니다.

```js
api.registerTheme({ id: "coc-sepia", label: "CoC 세피아",
  vars: { bg: "#1c1712", surface: "#2a221a", "surface-2": "#352b21", border: "#5a4632",
          text: "#efe3cf", "text-muted": "#b9a688", accent: "#d4a95a", "accent-text": "#1c1712", gold: "#d9b26a" } });
```

토큰: `bg`, `surface`, `surface-2`, `border`, `text`, `text-muted`, `accent`, `accent-text`, `danger`, `success`, `info`, `warn`, `gold`, `radius`, `shadow-alpha`, `ui-scale`, `font`, `font-display`.
룰 모듈의 화면도 `var(--crafter-*)` 토큰과 `cc-*` 공통 부품만 쓰면 테마 편집기로 함께 바뀝니다.

룰 전용 기능 (기능 관리 창에 자동 등장):

```js
api.registerCategory("coc", "CoC 7판", 60);
api.registerFeature({
  id: "coc-sanity-fx", module: "내모듈", category: "coc",
  title: "이성 판정 연출", description: "이성 판정 실패 시 화면 효과를 보여 줍니다.",
  scope: "world", default: true,
  options: [{ key: "intensity", label: "강도", type: "number", default: 0.6, min: 0, max: 1, step: 0.1 }],
  enable(ctx) {}, disable(ctx) {}, update(ctx) {}
});
```

룰 데이터를 백업에 넣으려면 룰셋 정의에 `settings`(registerSettings 형식)나 `backup: { get, set, description }`을 주거나 `api.registerBackupSection()`을 씁니다.

## API 목록

`CrafterCore` 전역 또는 `game.modules.get("crafter-core").api`

- 설정: `registerSettings(namespace, defs)` / `getSetting` / `setSetting`
- 룰셋·판정: `registerRuleset` / `getRuleset` / `listRulesets` / `getActiveRuleset` / `performCheck` / `postChatCard`
- 룰 프로필: `registerRuleProfile` / `getRuleProfile` / `listRuleProfiles` / `openRuleProfileEditor`
- 테마: `registerTheme` / `listThemes` / `THEME_TOKENS` / `openThemeEditor`
- 기능: `registerFeature` / `registerCategory` / `getFeature` / `listFeatures` / `getFeatureState` / `isEnabled` / `setFeatureEnabled` / `setFeatureOption` / `cssFeature` / `refreshFeatures` / `openFeaturePanel`
- 세션·연출: `registerCard` / `spotlight(actor, token)` / `getAdvantages` / `addAdvantage(userId, delta)` / `ADVANTAGE_HOOK` / `openDiceStats`
- 도구: `shareHandout` / `editPlayerTags` / `openChatSettings` / `openWiki` / `openClueBoard` / `createNote` / `registerBackupSection` / `startTutorial` / `runDiagnostics` / `downloadDiagnostics`
- 훅: `crafterCore.ready`, `crafterCore.rulesetRegistered`, `crafterCore.preCheck`, `crafterCore.check`, `crafterCore.featuresChanged`, `crafterCore.ruleProfileChanged`, `crafterCore.themesChanged`, `crafterCore.advantageChanged`
