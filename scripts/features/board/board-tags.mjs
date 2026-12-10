import { esc } from "../../ui/overlay.mjs";
import { pointAt } from "../../ui/string-art.mjs";

/**
 * 실에 다는 라벨
 * link.tag = { text, style, bg, fg, t }  (t: 실 위 위치 0~1)
 * 실이 출렁이면 라벨도 같이 흔들린다(실 모양에서 매번 자리를 다시 잡는다).
 */
export const TAG_STYLES = {
  tag: { label: "꼬리표 (매달림)", bg: "#E9D9AE", fg: "#2A2622" },
  flag: { label: "테이프 깃발", bg: "#F4EFE2", fg: "#2A2622" },
  dymo: { label: "라벨기 테이프", bg: "#1F1F22", fg: "#F4F4F0" },
  sticky: { label: "포스트잇 조각", bg: "#FFE873", fg: "#2A2622" },
  marker: { label: "증거 번호표", bg: "#F2C230", fg: "#1D1D1D" }
};
export const TAG_COLORS = ["#E9D9AE", "#F4EFE2", "#FFE873", "#F2C230", "#E8A0A0", "#A8D5E2", "#1F1F22", "#B23A3A"];
export const TAG_INKS = ["#2A2622", "#1D1D1D", "#F4F4F0", "#B23A3A", "#1F5FAE"];

export const tagOf = l => {
  if (!l.tag?.text) return null;
  const style = TAG_STYLES[l.tag.style] ? l.tag.style : "tag";
  const d = TAG_STYLES[style];
  return { text: l.tag.text, style, bg: l.tag.bg || d.bg, fg: l.tag.fg || d.fg, t: Number.isFinite(l.tag.t) ? l.tag.t : 0.5 };
};

/** 실 모양 g = {a, c, b}에서 라벨 자리와 기울기 */
export function tagPlace(g, t) {
  const p = pointAt(g.a, g.c, g.b, t);
  const dx = 2 * (1 - t) * (g.c.x - g.a.x) + 2 * t * (g.b.x - g.c.x);
  const dy = 2 * (1 - t) * (g.c.y - g.a.y) + 2 * t * (g.b.y - g.c.y);
  let ang = Math.atan2(dy, dx) * 180 / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  return { x: p.x, y: p.y, ang };
}

export function tagHTML(l, g) {
  const tag = tagOf(l);
  if (!tag || !g) return "";
  const { x, y, ang } = tagPlace(g, tag.t);
  // 매달린 꼬리표·번호표는 실 기울기를 조금만 따르고(무게로 늘어짐), 테이프·라벨은 실을 따라 눕는다
  // 실이 많이 기울면(세로에 가까우면) 테이프·라벨도 옆으로 삐져나오게 해서 글자가 읽히게 한다
  const hang = tag.style === "tag" || tag.style === "marker" || tag.style === "sticky" || Math.abs(ang) > 40;
  const rot = hang ? ang * 0.25 : ang;
  return `<div class="cb-tag style-${tag.style}" data-tag="${l.id}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--rot:${rot.toFixed(1)}deg;--tbg:${esc(tag.bg)};--tfg:${esc(tag.fg)}" title="끌어서 옮기기 · 누르면 고치기">
    <span class="cb-tag__in">${tag.style === "tag" ? `<i class="cb-tag__hole"></i>` : ""}<b>${esc(tag.text)}</b></span></div>`;
}
