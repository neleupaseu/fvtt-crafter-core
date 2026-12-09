# FVTT Crafter Core

룰과 무관하게 쓰는 **공통 기본 틀** 모듈입니다. Foundry VTT v13~v14 대상(v14.371 기준으로 작성).
각 룰 스레드(Call of Cthulhu 7판, Triangle Agency 등)의 특수 모듈은 이 코어 위에 얹습니다.

## 들어 있는 것

| 기능 | 설명 |
|---|---|
| 한국어 화면 보정 | Noto Sans KR 폰트, 어절 단위 줄바꿈(`keep-all`). 각 사용자가 설정에서 켜고 끌 수 있음 |
| 룰셋 등록 | `registerRuleset()`으로 룰 모듈이 자기 판정 규칙을 등록. 게임 시스템에 맞는 룰셋이 자동 선택됨 |
| 공통 판정 | `performCheck()` 하나로 굴림 → 룰셋 판정 → 채팅 카드 출력. Dice So Nice! 자동 연동 |
| 채팅 카드 | `postChatCard()`로 템플릿 기반 카드 게시. 공개 범위(public/self/gm/blind) 지정 가능 |
| 테마 레이어 | Crafter 다크/라이트 기본 테마, 룰 모듈이 `registerTheme()`으로 분위기 테마 추가. "자동"이면 활성 룰셋의 테마 적용 |
| 한국어 가독성 | 채팅·저널 줄 간격과 자간 보정 |
| 설정 도우미 | `registerSettings()`로 설정 여러 개를 한 번에 등록 |
| 훅 | `crafterCore.ready`, `crafterCore.rulesetRegistered`, `crafterCore.preCheck`, `crafterCore.check` |

## 설치 (내 PC 호스팅 기준)

1. 이 폴더(`crafter-core`)를 통째로 Foundry 데이터 폴더의 `Data/modules/` 안에 복사합니다.
   - 윈도우 기본 위치: `%localappdata%\FoundryVTT\Data\modules\crafter-core`
2. Foundry를 다시 켜고, 월드에 들어가 **모듈 관리**에서 `FVTT Crafter Core`를 켭니다.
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
- `registerTheme(def)` / `listThemes()` / `applyTheme()`
- `HOOKS`, `version`

## 앞으로 붙일 후보

- 공통 핸드아웃/단서 공개 도구 (Monk's Enhanced Journal과 연동)
- 장면 연출(Narrator Tools, Theatre Inserts) 연동 도우미
- 룰 번역 모듈용 Babele 매핑 도우미
