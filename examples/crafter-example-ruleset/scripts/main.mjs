const MODULE_ID = "crafter-example-ruleset";

// 1) 코어가 준비되면 룰셋을 등록한다.
Hooks.once("crafterCore.ready", api => {
  api.registerSettings(MODULE_ID, {
    criticalThreshold: {
      name: "대성공 기준값",
      hint: "이 값 이하로 나오면 대성공입니다.",
      type: Number,
      default: 1
    }
  });

  // 룰 전용 분위기 테마 (변수만 바꾸면 된다)
  api.registerTheme({
    id: "example-sepia",
    label: "예시: 세피아",
    vars: {
      bg: "#1c1712", surface: "#2a221a", "surface-2": "#352b21",
      border: "#5a4632", text: "#efe3cf", "text-muted": "#b9a688",
      accent: "#d4a95a", "accent-text": "#1c1712"
    }
  });

  // 룰 전용 기능: 기능 관리 창에 자동으로 나타나고 켜고 끌 수 있다.
  api.registerCategory("example", "예시 룰", 60);
  api.registerFeature({
    id: "example-sanity-glow",
    module: MODULE_ID,
    category: "example",
    title: "판정 실패 시 화면 붉게",
    description: "판정에 실패하면 화면 가장자리가 잠깐 붉게 빛납니다.",
    scope: "world",
    default: false,
    setup() {
      Hooks.on("crafterCore.check", result => {
        if (!api.isEnabled("example-sanity-glow") || result.outcome !== "failure") return;
        document.body.animate(
          [{ boxShadow: "inset 0 0 0 rgba(200,0,0,0)" }, { boxShadow: "inset 0 0 120px rgba(200,0,0,0.6)" }, { boxShadow: "inset 0 0 0 rgba(200,0,0,0)" }],
          { duration: 900 });
      });
    }
  });

  api.registerRuleset({
    id: "example-d100",
    label: "예시: d100 이하 판정",
    systems: [],            // 예: ["CoC7"] 처럼 특정 시스템에만 연결 가능
    theme: "example-sepia", // 테마 설정이 "자동"이면 이 테마가 적용됨
    // 룰 프로필: 주사위 통계의 판정 기준과 '지난 이야기' 보상 (GM이 도구 탭에서 덮어쓸 수 있음)
    profile: {
      label: "예시 d100",
      dice: [{ faces: 100, label: "판정", dir: "low", outcomes: [
        { label: "대성공", min: 1, max: 5, tone: "good" },
        { label: "대실패", min: 96, max: 100, tone: "bad" }] }],
      reward: { icon: "🎲", label: "보너스 주사위", amount: 1, note: "다음 판정 하나에 보너스 주사위 1개" }
    },
    async resolveCheck(req) {
      const roll = await new Roll("1d100").evaluate();
      const crit = api.getSetting("criticalThreshold", MODULE_ID);
      const total = roll.total;
      let outcome = "failure", outcomeLabel = "실패";
      if (total <= crit) { outcome = "success"; outcomeLabel = "대성공"; }
      else if (req.target != null && total <= req.target) { outcome = "success"; outcomeLabel = "성공"; }
      return { roll, total, outcome, outcomeLabel };
    }
  });
});

// 2) 다른 모듈의 판정 결과에 반응하는 예 (효과음, 로그, 통계 등)
Hooks.on("crafterCore.check", result => {
  if (result.ruleset !== "example-d100") return;
  console.log(`${MODULE_ID} | ${result.label}: ${result.total} → ${result.outcomeLabel}`);
});

// 사용 예 (매크로):
// await CrafterCore.performCheck({ label: "도서관 이용", target: 60, actor: _token?.actor });
