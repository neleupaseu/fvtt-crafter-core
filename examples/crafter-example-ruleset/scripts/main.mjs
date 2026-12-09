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

  api.registerRuleset({
    id: "example-d100",
    label: "예시: d100 이하 판정",
    systems: [],            // 예: ["CoC7"] 처럼 특정 시스템에만 연결 가능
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
