# 작업 규칙

- 커밋 메시지 첫 줄은 이전 커밋 대비 변경점을 한국어로 아주 짧게 쓴다 (예: "자리비움 복귀 안내 시간 수정").
- 기능 단위로 커밋·푸시한다. README 정리, 전체 테스트, 자세한 안내는 사용자가 "업데이트하자"고 할 때만 한다.
- 커밋할 때마다 module.json 버전을 올리고(작은 수정은 패치, 기능 묶음은 마이너) CHANGELOG.md에 한국어로 짧게 적는다. 사용자에게 보고할 때 버전 번호를 함께 알린다.
- 대상: Foundry VTT v14. 사용자 화면 문구는 한국어.
- 디자인: 새 화면은 `--crafter-*` 디자인 토큰(색·모서리·그림자·글꼴)과 공통 부품(`cc-*` 클래스, 공통 버튼·입력칸)만 써서 만든다. 색 값을 직접 박지 않는다. 그래야 테마 편집기로 전체가 함께 바뀐다.
- 룰마다 달라지는 판정 기준·보상은 하드코딩하지 말고 룰 프로필(`scripts/api/rule-profiles.mjs`)에서 읽는다.
- 배포: 버전을 올린 뒤 `python3 tools/build.py`를 돌려 module.json의 manifest/download를 맞추고 `dist/crafter-core-<버전>.zip`을 만든 다음, 함께 커밋·푸시한다. Foundry는 main의 module.json을 보고 자동 업데이트한다. GitHub 릴리스는 쓰지 않는다.
- v14 채팅 입력란은 `<prose-mirror id="chat-message">`다. 입력란 접근은 `scripts/ui/chat-input.mjs`로만 한다.
