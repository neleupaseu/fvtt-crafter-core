# Crafter Core Essential

룰과 무관하게 쓰는 **공통 기본 틀** 모듈입니다. Foundry VTT v13~v14 대상(v14.371 기준으로 작성).
각 룰 스레드(Call of Cthulhu 7판, Triangle Agency 등)의 특수 모듈은 이 코어 위에 얹습니다.

## 기능 관리 창

인게임에서 **설정 → 모듈 설정 → Crafter 기능 관리 열기** 또는 **Ctrl+Shift+K**로 엽니다.
모든 기능이 분류별 카드로 정리되어 있고, 각 카드에 설명, 적용 범위, 켜기/끄기 스위치, 세부 설정이 있습니다. 바꾸는 즉시 적용됩니다.

- **개인** 배지: 각자 자기 화면에만 적용 (누구나 변경)
- **월드** 배지: GM이 정하면 모든 참가자에게 적용 (GM만 변경)

| 분류 | 기능 | 범위 | 기본 | 세부 설정 |
|---|---|---|---|---|
| 한국어 | 한국어 폰트 | 개인 | 켜짐 | 고딕/명조 |
| 한국어 | 어절 단위 줄바꿈 | 개인 | 켜짐 | |
| 한국어 | 한국어 가독성 보정 | 개인 | 켜짐 | 줄 간격 |
| 테마 | 화면 테마 | 개인 | 켜짐 | 테마 선택(자동/다크/라이트/룰 테마), 유리 질감, 흐림 강도, 불투명도 |
| 채팅 | 채팅 초상화 | 월드 | 켜짐 | 이미지 종류, 모양, 크기, 플레이어 아바타 대체 |
| 채팅 | 채팅 이름·글자 색상 | 월드 | 켜짐 | 이름 색 적용, 글자 색 적용 |
| 채팅 | 입력 중 표시 | 월드 | 켜짐 | |
| 채팅 | 나만의 명령어 | 개인 | 켜짐 | |
| 세션 진행 | 핸드아웃 빠른 공개 | 월드 | 켜짐 | |
| 세션 진행 | 안전·진행 카드 (X카드, 자리비움, 쉬는시간) | 월드 | 켜짐 | X카드 자동 닫힘, 알림음 |
| 세션 진행 | 접속 상태 표시 | 월드 | 켜짐 | GM 접속·끊김 알림, 알림음 |
| 화면 정리 | 매크로 바 자동 숨김 | 개인 | 꺼짐 | |
| 화면 정리 | 접속자 목록 접기 | 개인 | 꺼짐 | |
| 화면 정리 | Foundry 로고 숨기기 | 개인 | 꺼짐 | |
| 접근성 | 키보드 포커스 강조 | 개인 | 켜짐 | |
| 접근성 | 움직임 줄이기 | 개인 | 꺼짐 | |

### 안전·진행 카드 (왼쪽 아래 '카드' 버튼)

- **X카드**: 익명. 함께 보낼 말 입력 가능. 기본은 모두의 화면 전체에 표시, "GM에게만 보내기"를 체크하면 GM에게만.
- **자리비움**: 사유와 예상 시간(분) 입력. 다른 사람에게는 왼쪽 아래에 작고 반투명한 안내로 보이고, 본인 화면 가운데에는 배경이 살짝 어두워지며 "복귀하기" 버튼이 뜸. 누르면 모두에게 5초간 복귀 안내.
- **쉬는시간**: 플레이어는 사유·시간을 적어 휴식 요청 알림을 보냄. GM은 요청 또는 공지 선택. 공지하면 게임이 일시정지되고 모두에게 타이머가 뜨며(배경 살짝 어둡게), 0초가 되면 알림음과 함께 종료 안내. GM에게는 재개 버튼이 있고, 누르면 일시정지가 풀림. 플레이어의 요청 알림에서 GM이 바로 "공지로 시작"도 가능.

### 핸드아웃 빠른 공개 (GM)

저널, 저널 페이지, 이미지 창 위쪽의 **빠른 공개** 버튼 또는 저널 목록 우클릭 → **빠른 공개**.
- 대상: 기본은 **전체**. 접속한 플레이어 중 한 명을 누르면 전체가 자동으로 꺼지고 그 사람만 선택. 여러 명 선택 가능. 모두 해제하면 다시 전체.
- **태그**: 플레이어에게 태그(예: 탐사자팀, 1층)를 붙여 두고 태그 단위로 선택. 태그 관리는 공개 창의 '태그 관리' 또는 기능 관리 창 → 도구 탭.
- 닫힘: 기본은 **직접 닫을 때까지 유지**, 또는 N초 뒤 자동 닫힘(남은 시간 막대 표시).
- 플레이어 권한을 바꾸지 않고 GM이 내용을 그려서 보내므로, 비공개 저널도 그 내용만 보여 줄 수 있음(비밀 블록은 제외).

### 채팅 설정 (채팅 입력란 오른쪽 위 팔레트 버튼)

- **색상**: 캐릭터 이름 색, 채팅 글자 색을 각각 헥스 코드 입력 / 팔레트 / 차분한 프리셋 16색으로 지정. 미리보기 제공, 모두에게 동일하게 보임.
- **입력 중 묘사**: 내가 혼자 입력할 때 보일 문구. `{name}` 닉네임, `{char}` 캐릭터 이름. 2명이 동시에 입력하면 "A님과 B님이 입력 중", 3명 이상이면 "여러 사람들이 입력 중".
- **명령어**: 나만 쓰는 별칭. 예: `/ㄱ` → `/roll 1d100`이면 `/ㄱ +20`은 `/roll 1d100 +20`으로 보내짐. 기본 명령어도 그대로 사용 가능.

### 접속 상태 (카드 버튼 오른쪽)

신호 아이콘 색(초록·노랑·빨강)과 내 지연 시간(ms), 접속 인원을 표시. 마우스를 올리면 참가자별 지연 시간 목록. GM은 접속·끊김 알림을 받음.

### 도구 탭: 채팅 로그 내보내기

기능 관리 창의 **도구** 탭에서 HTML(초상화·이미지 포함, 라이트/다크), 마크다운, 텍스트로 저장. 범위(전체/오늘/최근 N개), 주사위 결과, 귓속말 포함 여부 선택.

외부 모듈에서 아이디어를 참고한 기능은 카드 아래에 출처가 표시됩니다. 코드는 모두 v14 API로 새로 작성했습니다.

## 개발자용 API 요약

| 기능 | 설명 |
|---|---|
| 기능 등록 | `registerFeature()`로 룰 모듈 기능을 기능 관리 창에 추가 |
| 룰셋 등록 | `registerRuleset()`으로 판정 규칙 등록. 게임 시스템에 맞는 룰셋이 자동 선택 |
| 공통 판정 | `performCheck()`로 굴림 → 룰셋 판정 → 채팅 카드. Dice So Nice! 연동 |
| 테마 | `registerTheme()`으로 룰별 분위기 테마 추가 |
| 훅 | `crafterCore.ready`, `crafterCore.rulesetRegistered`, `crafterCore.preCheck`, `crafterCore.check`, `crafterCore.featuresChanged` |

## 설치 (내 PC 호스팅 기준)

1. 이 폴더(`crafter-core`)를 통째로 Foundry 데이터 폴더의 `Data/modules/` 안에 복사합니다.
   - 윈도우 기본 위치: `%localappdata%\FoundryVTT\Data\modules\crafter-core`
2. Foundry를 다시 켜고, 월드에 들어가 **모듈 관리**에서 `Crafter Core Essential`을 켭니다.
3. 함께 추천하는 모듈: Rutz's Translation: Korean [Core](v14 검증), Babele, libWrapper, socketlib, Dice So Nice!

## 룰 모듈 만드는 법

`examples/crafter-example-ruleset`을 복사해서 시작하면 됩니다. 핵심은 세 가지입니다.

```js
// module.json 의 relationships.requires 에 crafter-core 추가

Hooks.once("crafterCore.ready", api => {
  api.registerRuleset({
    id: "coc7",
    label: "Call of Cthulhu 7판",
    systems: ["CoC7"],                 // 이 시스템에서 자동 활성화
    chatTemplate: "modules/내모듈/templates/check.hbs",  // 선택: 자체 카드
    async resolveCheck(req) {
      const roll = await new Roll("1d100").evaluate();
      return { roll, total: roll.total, outcome: "success", outcomeLabel: "보통 성공" };
    }
  });
});
```

룰 전용 테마 (색만 지정하면 됨):

```js
api.registerTheme({
  id: "coc-sepia", label: "CoC 세피아",
  vars: { bg: "#1c1712", surface: "#2a221a", "surface-2": "#352b21", border: "#5a4632",
          text: "#efe3cf", "text-muted": "#b9a688", accent: "#d4a95a", "accent-text": "#1c1712" }
});
// registerRuleset({ ..., theme: "coc-sepia" })
```

쓸 수 있는 변수: `bg`, `surface`, `surface-2`, `border`, `text`, `text-muted`, `accent`, `accent-text`, `radius`, `shadow`.
레이아웃 정리는 Carolingian UI에 맡기고, crafter 테마는 색·모서리·그림자만 다룹니다.

룰 전용 기능 (기능 관리 창에 자동 등장):

```js
api.registerCategory("coc", "CoC 7판", 60);
api.registerFeature({
  id: "coc-sanity-fx", module: "내모듈", category: "coc",
  title: "이성 판정 연출", description: "이성 판정 실패 시 화면 효과를 보여 줍니다.",
  scope: "world", default: true,
  options: [{ key: "intensity", label: "강도", type: "number", default: 0.6, min: 0, max: 1, step: 0.1 }],
  enable(ctx) { /* 켜질 때 */ }, disable(ctx) { /* 꺼질 때 */ }, update(ctx) { /* 옵션 변경 */ }
});
// 간단한 CSS 토글이면: ...api.cssFeature("내-클래스", { intensity: "--내-변수" })
```

매크로나 시트에서 판정:

```js
await CrafterCore.performCheck({ label: "듣기", target: 50, actor: _token?.actor, mode: "public" });
```

판정 결과 객체(`resolveCheck` 반환값)에 넣을 수 있는 값: `roll`, `total`, `outcome`(카드 CSS 클래스 `outcome-*`가 됨), `outcomeLabel`, `details`(HTML) 및 룰 모듈이 원하는 임의 필드(자체 템플릿에서 사용).

## API 목록

`CrafterCore` 전역 또는 `game.modules.get("crafter-core").api`

- `registerSettings(namespace, defs)` / `getSetting(key, namespace?)` / `setSetting(key, value, namespace?)`
- `registerRuleset(def)` / `getRuleset(id)` / `listRulesets()` / `getActiveRuleset()`
- `performCheck(request)` → 결과 객체 (`preCheck` 훅에서 `false` 반환 시 `null`)
- `postChatCard(data, { template, speaker, rolls, mode, flags })`
- `registerTheme(def)` / `listThemes()`
- `registerFeature(def)` / `registerCategory(id, label, order)` / `getFeature(id)` / `listFeatures()` / `getFeatureState(id)` / `isEnabled(id)` / `setFeatureEnabled(id, on)` / `setFeatureOption(id, key, value)` / `cssFeature(cls, vars)` / `refreshFeatures()` / `openFeaturePanel()`
- `shareHandout(journalOrPageOrImagePath)` / `editPlayerTags()` / `openChatSettings()`
- `HOOKS`, `version`

## 앞으로 붙일 후보

- 공통 핸드아웃/단서 공개 도구 (Monk's Enhanced Journal과 연동)
- 장면 연출(Narrator Tools, Theatre Inserts) 연동 도우미
- 룰 번역 모듈용 Babele 매핑 도우미
