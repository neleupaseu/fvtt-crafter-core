/**
 * 압정과 실을 그리는 공용 도구 (메인 화면 메모, 수사 보드가 함께 쓴다).
 *
 *  - 압정: 위에서 내려다보되 살짝 비스듬한(쿼터뷰) 모양. 압정·칼·스테이플러·편지 봉인·테이프·클립.
 *    색은 CSS 변수 --pin. anchor는 실이 감기는 자리(그림 상자 안 비율).
 *  - 실: 꼰 실처럼 보이도록 바탕 선 + 꼬임 무늬 두 겹 + 그림자.
 *  - 흔들림: 끝점이 움직이면 실이 한 박자 늦게 따라오며 출렁이다 멎는다.
 *  - 실 끝은 메모(카드) id 이거나, 다른 실의 한 점("L:<실 id>:<0~1>")일 수 있다.
 */

export const PIN_STYLES = { pushpin: "압정", knife: "칼", staple: "스테이플러", seal: "편지 봉인", tape: "테이프", clip: "클립", magnet: "자석" };
export const PIN_COLORS = ["#D63A3A", "#F28C28", "#F2C230", "#3BAA5C", "#3478D4", "#8E5BD0", "#3A3A3A", "#FAFAFA"];
export const STRING_COLORS = ["#C0392B", "#E67E22", "#E6B800", "#2E8B57", "#2F6FB5", "#7D3C98", "#2B2B2B", "#F2F2F2"];

/** 실이 감기는 자리 (32×36 그림 안의 비율) */
export const PIN_ANCHOR = {
  pushpin: { x: 0.47, y: 0.66 }, knife: { x: 0.74, y: 0.72 }, staple: { x: 0.5, y: 0.47 },
  seal: { x: 0.5, y: 0.5 }, tape: { x: 0.5, y: 0.48 }, clip: { x: 0.5, y: 0.3 }, magnet: { x: 0.5, y: 0.52 }
};

const mix = (pct, other) => `color-mix(in srgb, var(--pin, #D63A3A) ${pct}%, ${other})`;
const f = (fill, extra = "") => `style="fill:${fill}${extra}"`;

const ART = {
  // 비스듬히 꽂힌 압정: 넓은 받침 → 목 → 둥근 머리, 오른쪽 아래로 그림자
  pushpin: () => `
    <ellipse cx="19" cy="27" rx="9" ry="3.2" ${f("rgb(0 0 0 / 30%)")}/>
    <g transform="rotate(-16 15 23)">
      <ellipse cx="15" cy="23.2" rx="10" ry="4.2" ${f(mix(62, "#000"))}/>
      <ellipse cx="15" cy="22" rx="10" ry="3.8" ${f("var(--pin, #D63A3A)")}/>
      <ellipse cx="12" cy="21.2" rx="5" ry="1.4" ${f(mix(45, "#fff"), ";opacity:.7")}/>
      <path d="M11.2,21 L12.2,11.5 L17.8,11.5 L18.8,21 Z" ${f(mix(80, "#000"))}/>
      <path d="M11.2,21 L12.2,11.5 L14.4,11.5 L14,21 Z" ${f(mix(55, "#fff"), ";opacity:.55")}/>
      <ellipse cx="15" cy="11.6" rx="7.2" ry="3" ${f(mix(65, "#000"))}/>
      <path d="M7.8,7.6 L7.8,11.4 A7.2,3 0 0 0 22.2,11.4 L22.2,7.6 Z" ${f("var(--pin, #D63A3A)")}/>
      <ellipse cx="15" cy="7.6" rx="7.2" ry="3" ${f(mix(60, "#fff"))}/>
      <ellipse cx="12.4" cy="6.9" rx="2.6" ry="1" ${f("#fff", ";opacity:.75")}/>
    </g>`,
  // 칼: 손잡이와 날 일부가 보이게 비스듬히 꽂힘
  knife: () => `
    <path d="M6,8 L24,27" style="stroke:rgb(0 0 0 / 28%);stroke-width:5;stroke-linecap:round;transform:translate(2px,3px)"/>
    <path d="M17.5,18.5 L24.5,26.5 L22.6,27.4 L16.4,20.2 Z" ${f("#C9CED6")}/>
    <path d="M17.5,18.5 L24.5,26.5 L23.6,27" style="stroke:#fff;stroke-width:.6;fill:none;opacity:.8"/>
    <path d="M14.6,20.6 L20,15.2" style="stroke:#8C939C;stroke-width:2.6;stroke-linecap:round"/>
    <path d="M4.5,5.5 L17,18" style="stroke:${mix(70, "#2A1A10")};stroke-width:5.5;stroke-linecap:round"/>
    <path d="M4.5,5.5 L17,18" style="stroke:${mix(40, "#fff")};stroke-width:1.4;stroke-linecap:round;opacity:.6;transform:translate(-1px,-1px)"/>
    <circle cx="8.5" cy="9.5" r=".9" ${f("#E8E2D0")}/><circle cx="13" cy="14" r=".9" ${f("#E8E2D0")}/>`,
  // 스테이플러 심: 종이를 뚫은 금속 띠 하나
  staple: () => `
    <rect x="6" y="17" width="21" height="3.4" rx="1" ${f("rgb(0 0 0 / 25%)")}/>
    <rect x="5" y="15" width="21" height="3.2" rx="1.2" ${f(mix(18, "#B8BEC6"))}/>
    <rect x="5" y="15" width="21" height="1.2" rx=".6" ${f("#fff", ";opacity:.75")}/>
    <rect x="4.2" y="14.6" width="2.4" height="4" rx="1" ${f("#8C939C")}/><rect x="24.4" y="14.6" width="2.4" height="4" rx="1" ${f("#8C939C")}/>`,
  // 편지 봉인: 녹은 밀랍 덩어리와 찍힌 문양
  seal: () => `
    <path d="M16,4.5 C21,3.5 27,7 27.5,12.5 C30,15 28.5,20.5 26,22.5 C25,27.5 19.5,30.5 15,29 C10,30 5,26 5,21.5 C2.6,18 3.6,12.5 6.5,10.5 C7.5,6.5 11.5,4.5 16,4.5 Z"
      ${f(mix(65, "#000"))} transform="translate(1 1.4)"/>
    <path d="M16,4.5 C21,3.5 27,7 27.5,12.5 C30,15 28.5,20.5 26,22.5 C25,27.5 19.5,30.5 15,29 C10,30 5,26 5,21.5 C2.6,18 3.6,12.5 6.5,10.5 C7.5,6.5 11.5,4.5 16,4.5 Z" ${f("var(--pin, #A4161A)")}/>
    <circle cx="16" cy="17" r="7.6" style="fill:none;stroke:${mix(55, "#000")};stroke-width:1.4"/>
    <circle cx="16" cy="17" r="7.6" style="fill:none;stroke:${mix(55, "#fff")};stroke-width:.6;transform:translate(-.6px,-.6px);opacity:.7"/>
    <path d="M16,12 L17.4,15.6 L21,15.8 L18.2,18 L19.2,21.6 L16,19.6 L12.8,21.6 L13.8,18 L11,15.8 L14.6,15.6 Z" ${f(mix(60, "#000"))}/>
    <ellipse cx="11" cy="9.5" rx="3" ry="1.4" ${f("#fff", ";opacity:.35")} transform="rotate(-30 11 9.5)"/>`,
  // 테이프: 반투명 띠, 끝이 톱니
  tape: () => `
    <g transform="rotate(-14 16 17)">
      <path d="M3,12 L5,13 L3,14.5 L5,16 L3,17.5 L5,19 L3,21.5 L29,21.5 L27,19.5 L29,18 L27,16.5 L29,15 L27,13.5 L29,12 Z" ${f(mix(22, "rgb(250 244 215)"), ";opacity:.78")}/>
      <path d="M4,12.6 L28,12.6" style="stroke:#fff;stroke-width:.8;opacity:.6"/>
    </g>`,
  // 자석: 화이트보드용 둥글고 납작한 자석 (살짝 비스듬히 본 원기둥)
  magnet: () => `
    <ellipse cx="18" cy="25" rx="11" ry="4.6" ${f("rgb(0 0 0 / 30%)")}/>
    <path d="M5,17 L5,21 A11,4.6 0 0 0 27,21 L27,17 Z" ${f(mix(65, "#000"))}/>
    <ellipse cx="16" cy="17" rx="11" ry="4.6" ${f("var(--pin, #D63A3A)")}/>
    <ellipse cx="16" cy="16.4" rx="8.6" ry="3.2" ${f(mix(55, "#fff"))}/>
    <ellipse cx="13" cy="15.6" rx="3.4" ry="1.1" ${f("#fff", ";opacity:.7")}/>`,
  // 클립: 종이 위쪽을 문 철사 클립
  clip: () => `
    <path d="M12,30 L12,6 A4,4 0 0 1 20,6 L20,26 A2.6,2.6 0 0 1 14.8,26 L14.8,9" style="fill:none;stroke:rgb(0 0 0 / 30%);stroke-width:2.2;transform:translate(1.4px,1.6px)"/>
    <path d="M12,30 L12,6 A4,4 0 0 1 20,6 L20,26 A2.6,2.6 0 0 1 14.8,26 L14.8,9" style="fill:none;stroke:${mix(45, "#9AA2AC")};stroke-width:2;stroke-linecap:round"/>
    <path d="M12,30 L12,6 A4,4 0 0 1 20,6" style="fill:none;stroke:#fff;stroke-width:.6;opacity:.7"/>`
};

/** 압정 그림 (svg 문자열). 색은 감싸는 요소의 --pin */
export function pinSVG(style = "pushpin") {
  const draw = ART[style] ?? ART.pushpin;
  return `<svg class="crafter-pinart" viewBox="0 0 32 36" aria-hidden="true">${draw()}</svg>`;
}

/* ───────── 실 ───────── */

/** 꼰 실 한 가닥 (hit: 누르기 쉬운 넓은 투명 선) */
export function stringSVG(d, color, { id = "", cls = "", hit = true } = {}) {
  const c = color || STRING_COLORS[0];
  return `<g class="cs-line ${cls}" ${id ? `data-link="${id}"` : ""} style="--string:${c}">
    ${hit ? `<path class="cs-hit" d="${d}"/>` : ""}
    <path class="cs-shadow" d="${d}"/>
    <path class="cs-base" d="${d}"/>
    <path class="cs-twist" d="${d}"/>
    <path class="cs-fiber" d="${d}"/>
  </g>`;
}

const r1 = n => Math.round(n * 10) / 10;

/** 처지는 정도: 길수록 더 처진다 */
export function baseSag(a, b) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  return Math.min(90, 10 + dist * 0.16);
}

export const curvePath = (a, c, b) => `M${r1(a.x)},${r1(a.y)} Q${r1(c.x)},${r1(c.y)} ${r1(b.x)},${r1(b.y)}`;

export function pointAt(a, c, b, t) {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** 곡선 위에서 p와 가장 가까운 t와 거리 */
export function nearestT(a, c, b, p) {
  let best = { t: 0.5, d: Infinity };
  for (let i = 1; i < 40; i++) {
    const t = i / 40;
    const q = pointAt(a, c, b, t);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < best.d) best = { t, d };
  }
  return best;
}

/* ───────── 실 끝 ───────── */

export const linkEnd = (linkId, t) => `L:${linkId}:${Math.round(t * 1000) / 1000}`;
export function parseEnd(end) {
  if (typeof end !== "string" || !end.startsWith("L:")) return { card: end };
  const [, link, t] = end.split(":");
  return { link, t: Math.min(0.95, Math.max(0.05, Number(t) || 0.5)) };
}
/** 이 실이 (직접·간접으로) 기대고 있는 카드들 */
export function endsCards(links, end, seen = new Set()) {
  const e = parseEnd(end);
  if (e.card) return [e.card];
  if (seen.has(e.link)) return [];
  seen.add(e.link);
  const l = links.find(k => k.id === e.link);
  return l ? [...endsCards(links, l.a, seen), ...endsCards(links, l.b, seen)] : [];
}

/* ───────── 흔들림 ───────── */

/**
 * 실마다 출렁임 상태를 기억한다. 가운데점이 움직이면 실이 반대로 끌렸다가 용수철처럼 돌아온다.
 * 흔들리는 동안 active가 true라 그리는 쪽이 다음 프레임을 요청한다.
 */
export class Sway {
  constructor({ k = 0.09, damp = 0.12, pull = 0.55, max = 70 } = {}) {
    Object.assign(this, { k, damp, pull, max });
    this.state = new Map();
    this.active = false;
  }
  /** 이번 프레임의 조절점. kick: 바깥에서 준 흔들림(다른 사람이 끌 때 등) */
  control(id, a, b) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let s = this.state.get(id);
    if (!s) { s = { ox: 0, oy: 0, vx: 0, vy: 0, mx: mid.x, my: mid.y }; this.state.set(id, s); }
    const dx = mid.x - s.mx, dy = mid.y - s.my;
    s.mx = mid.x; s.my = mid.y;
    if (Math.abs(dx) < 200 && Math.abs(dy) < 200) { s.vx -= dx * this.pull; s.vy -= dy * this.pull * 0.6; }
    s.vx += -this.k * s.ox - this.damp * s.vx;
    s.vy += -this.k * s.oy - this.damp * s.vy;
    s.ox = Math.max(-this.max, Math.min(this.max, s.ox + s.vx));
    s.oy = Math.max(-this.max, Math.min(this.max, s.oy + s.vy));
    if (Math.abs(s.vx) + Math.abs(s.vy) > 0.03 || Math.abs(s.ox) + Math.abs(s.oy) > 0.08) this.active = true;
    else { s.ox = s.oy = s.vx = s.vy = 0; }
    return { x: mid.x + s.ox, y: mid.y + baseSag(a, b) + s.oy };
  }
  /** 손으로 튕긴 것처럼 흔든다 */
  pluck(id, power = 8) {
    const s = this.state.get(id);
    if (s) { s.vy += power; s.vx += (Math.random() - 0.5) * power; this.active = true; }
  }
  forget(keep) { for (const id of this.state.keys()) if (!keep.has(id)) this.state.delete(id); }
}

/**
 * 실 전부의 모양을 구한다. cardPoint(id) → {x,y}|null.
 * 다른 실에 이어진 실은 그 실의 모양을 먼저 구한 뒤에 구한다(최대 4단).
 * 돌려주는 값: Map(id → {a, c, b})
 */
export function solveLinks(links, cardPoint, sway) {
  const out = new Map();
  const endPoint = end => {
    const e = parseEnd(end);
    if (e.card) return cardPoint(e.card);
    const g = out.get(e.link);
    return g ? pointAt(g.a, g.c, g.b, e.t) : undefined;   // undefined: 아직 못 구함
  };
  let pending = [...links];
  for (let pass = 0; pass < 5 && pending.length; pass++) {
    const next = [];
    for (const l of pending) {
      const a = endPoint(l.a), b = endPoint(l.b);
      if (a === undefined || b === undefined) { next.push(l); continue; }
      if (!a || !b) continue;
      out.set(l.id, { a, b, c: sway ? sway.control(l.id, a, b) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + baseSag(a, b) } });
    }
    if (next.length === pending.length) break;
    pending = next;
  }
  return out;
}

/** 좌표 p에서 가장 가까운 실 (tolerance 안) */
export function hitString(geo, p, tolerance = 10, skip = null) {
  let best = null;
  for (const [id, g] of geo) {
    if (skip && skip(id)) continue;
    const n = nearestT(g.a, g.c, g.b, p);
    if (n.d <= tolerance && (!best || n.d < best.d)) best = { id, t: n.t, d: n.d };
  }
  return best;
}

/** 색 코드 → 사람이 읽는 이름 (화면 읽기 프로그램용 aria-label) */
export function colorName(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(hex ?? "").trim());
  if (!m) return "색";
  const [r, g, b] = m.slice(1).map(h => parseInt(h, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d < 0.08) return l > 0.85 ? "흰색" : l < 0.2 ? "검정" : "회색";
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 20 || h >= 340) return l < 0.35 && s < 0.7 ? "갈색" : (l > 0.75 ? "분홍" : "빨강");
  if (h < 45) return l < 0.4 ? "갈색" : (s < 0.45 ? "황토색" : "주황");
  if (h < 70) return l > 0.85 ? "연노랑" : "노랑";
  if (h < 165) return "초록";
  if (h < 200) return "청록";
  if (h < 255) return l > 0.75 ? "하늘색" : "파랑";
  if (h < 300) return "보라";
  return "분홍";
}
