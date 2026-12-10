/**
 * 수사 보드 서류 양식. 타자기로 만들고, 카드·파일철에서 같은 모양으로 보여 준다.
 * fields: [키, 이름, 긴 칸이면 "long"]. title: 카드 제목으로 쓰는 칸. main: 메모를 타자기에 넣을 때 본문이 들어가는 칸.
 */
export const FORMS = {
  person: {
    label: "인물 기록", head: "PERSONNEL RECORD", icon: "fa-solid fa-user", title: "name", main: "memo", photo: true,
    fields: [["name", "이름"], ["age", "나이·성별"], ["job", "직업"], ["org", "소속"], ["look", "외모"], ["trait", "성격·특징", "long"], ["rel", "관계"], ["memo", "비고", "long"]]
  },
  faction: {
    label: "세력 보고서", head: "ORGANIZATION REPORT", icon: "fa-solid fa-people-group", title: "name", main: "memo",
    fields: [["name", "세력명"], ["leader", "지도자"], ["base", "근거지"], ["goal", "목적", "long"], ["members", "구성원"], ["assets", "자원"], ["memo", "비고", "long"]]
  },
  incident: {
    label: "사건 기록", head: "INCIDENT REPORT", icon: "fa-solid fa-triangle-exclamation", title: "name", main: "story",
    fields: [["name", "사건명"], ["when", "일시"], ["where", "장소"], ["who", "관련 인물"], ["story", "경위", "long"], ["evidence", "증거", "long"], ["open", "풀리지 않은 점", "long"]]
  },
  object: {
    label: "물건 감정서", head: "EVIDENCE TAG", icon: "fa-solid fa-magnifying-glass", title: "name", main: "trait", photo: true,
    fields: [["name", "물건명"], ["look", "외형"], ["origin", "출처"], ["owner", "소유자"], ["trait", "특징", "long"], ["memo", "비고", "long"]]
  },
  place: {
    label: "장소 조사서", head: "SITE SURVEY", icon: "fa-solid fa-location-dot", title: "name", main: "feature", photo: true,
    fields: [["name", "장소명"], ["where", "위치"], ["feature", "특징", "long"], ["who", "관련 인물"], ["memo", "비고", "long"]]
  },
  report: {
    label: "보고서", head: "FIELD REPORT", icon: "fa-solid fa-file-lines", title: "name", main: "body",
    fields: [["name", "제목"], ["body", "내용", "long"]]
  }
};

export const formOf = c => FORMS[c?.form] ?? FORMS.report;

/** 간단 메모를 양식에 옮긴다: 제목 → 제목 칸, 글 → 본문 칸 */
export function fieldsFromNote(form, note) {
  const f = FORMS[form] ?? FORMS.report;
  return { [f.title]: note.title ?? "", [f.main]: note.body ?? note.text ?? "" };
}
