import { findPortrait } from "../features/chat-portrait.mjs";
import { esc } from "../ui/overlay.mjs";

/**
 * 채팅 로그 내보내기.
 * @param {object} o
 * @param {"html"|"md"|"txt"} o.format
 * @param {"all"|"today"|"recent"} o.range
 * @param {number} o.recent       range=recent일 때 개수
 * @param {boolean} o.whispers    귓속말 포함 (내가 볼 수 있는 것만)
 * @param {boolean} o.rolls       주사위 결과 포함
 * @param {boolean} o.portraits   초상화 포함 (HTML)
 * @param {boolean} o.embed       이미지를 파일 안에 넣기 (HTML, 파일이 커짐)
 * @param {"light"|"dark"} o.theme
 * @param {string} o.title
 * @returns {Promise<number>} 내보낸 메시지 수
 */
export async function exportChat(o) {
  const messages = pickMessages(o);
  if (!messages.length) {
    ui.notifications.warn("내보낼 메시지가 없어요.");
    return 0;
  }
  const title = o.title?.trim() || defaultTitle();
  let data, mime, ext;
  if (o.format === "html") { data = await toHTML(messages, o, title); mime = "text/html"; ext = "html"; }
  else if (o.format === "md") { data = toMarkdown(messages, o, title); mime = "text/markdown"; ext = "md"; }
  else { data = toText(messages, o, title); mime = "text/plain"; ext = "txt"; }
  download(data, mime, `${safeName(title)}.${ext}`);
  ui.notifications.info(`메시지 ${messages.length}개를 내보냈어요.`);
  return messages.length;
}

export function defaultTitle() {
  const d = new Date();
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `${game.world?.title ?? "Foundry"} 세션 로그 ${ymd}`;
}

export function countMessages(o) { return pickMessages(o).length; }

function pickMessages(o) {
  let list = game.messages.contents.filter(m => m.visible);
  if (!o.whispers) list = list.filter(m => !(m.whisper?.length));
  if (!o.rolls) list = list.filter(m => !(m.rolls?.length) || stripText(m.content));
  if (o.range === "today") {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    list = list.filter(m => m.timestamp >= start.getTime());
  } else if (o.range === "recent") {
    list = list.slice(-Math.max(1, o.recent || 100));
  }
  return list;
}

function speakerName(m) {
  return m.alias ?? m.speaker?.alias ?? m.author?.name ?? "알 수 없음";
}

function isIC(m) { return !!(m.speaker?.actor || m.speaker?.token); }

function timeText(m) {
  return new Date(m.timestamp).toLocaleString("ko-KR", { hour: "2-digit", minute: "2-digit", month: "numeric", day: "numeric" });
}

function stripText(html) {
  const div = document.createElement("div");
  div.innerHTML = html ?? "";
  div.querySelectorAll("script, style").forEach(n => n.remove());
  return (div.innerText ?? div.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

function rollSummary(m) {
  return (m.rolls ?? []).map(r => `${r.formula} = ${r.total}`).join(", ");
}

function whisperTo(m) {
  if (!m.whisper?.length) return "";
  return m.whisper.map(id => game.users.get(id)?.name).filter(Boolean).join(", ");
}

/* ───────── 텍스트 / 마크다운 ───────── */

function toText(list, o, title) {
  const lines = [title, "=".repeat(20), ""];
  for (const m of list) {
    const body = stripText(m.content);
    const roll = o.rolls ? rollSummary(m) : "";
    const w = whisperTo(m);
    lines.push(`[${timeText(m)}] ${speakerName(m)}${w ? ` (귓속말 → ${w})` : ""}: ${[body, roll && `🎲 ${roll}`].filter(Boolean).join(" ")}`);
  }
  return lines.join("\n");
}

function toMarkdown(list, o, title) {
  const out = [`# ${title}`, ""];
  for (const m of list) {
    const body = stripText(m.content).replace(/\n/g, "  \n");
    const roll = o.rolls ? rollSummary(m) : "";
    const w = whisperTo(m);
    const name = isIC(m) ? `**${speakerName(m)}**` : `*${speakerName(m)}*`;
    out.push(`${name}${w ? ` _(귓속말 → ${w})_` : ""} · <sub>${timeText(m)}</sub>  `);
    if (body) out.push(body + "  ");
    if (roll) out.push(`🎲 \`${roll}\``);
    out.push("");
  }
  return out.join("\n");
}

/* ───────── HTML ───────── */

const imgCache = new Map();
async function imageSrc(src, embed) {
  const abs = new URL(src, window.location.origin + "/").href;
  if (!embed) return abs;
  if (imgCache.has(abs)) return imgCache.get(abs);
  try {
    const blob = await (await fetch(abs)).blob();
    const data = await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    imgCache.set(abs, data);
    return data;
  } catch { return abs; }
}

async function toHTML(list, o, title) {
  const portraitOpts = { source: "actor", userAvatar: true };
  const rows = [];
  for (const m of list) {
    const div = document.createElement("div");
    div.innerHTML = m.content ?? "";
    div.querySelectorAll("script, style, button, input").forEach(n => n.remove());
    for (const img of div.querySelectorAll("img[src]")) img.src = await imageSrc(img.getAttribute("src"), o.embed);
    const src = o.portraits ? findPortrait(m, portraitOpts) : null;
    const portrait = src ? `<img class="p" src="${esc(await imageSrc(src, o.embed))}" alt="">` : `<div class="p ph">${esc(speakerName(m).slice(0, 1))}</div>`;
    const roll = o.rolls ? rollSummary(m) : "";
    const w = whisperTo(m);
    const color = m.author?.color?.css ?? m.author?.color ?? "#888";
    rows.push(`<article class="msg ${isIC(m) ? "ic" : "ooc"}${w ? " whisper" : ""}" style="--c:${esc(color)}">
      ${o.portraits ? portrait : ""}
      <div class="b"><header><strong>${esc(speakerName(m))}</strong>${w ? `<span class="w">귓속말 → ${esc(w)}</span>` : ""}<time>${esc(timeText(m))}</time></header>
      <div class="c">${div.innerHTML}</div>${roll ? `<div class="r">🎲 ${esc(roll)}</div>` : ""}</div></article>`);
  }
  const dark = o.theme === "dark";
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&display=swap">
<style>
:root{--bg:${dark ? "#16181d" : "#f4f5f7"};--card:${dark ? "#1f232b" : "#fff"};--bd:${dark ? "#343a46" : "#dde1e7"};--tx:${dark ? "#e6e8ec" : "#1d2129"};--mu:${dark ? "#9aa3b2" : "#6b7380"};--ac:${dark ? "#7aa2f7" : "#3a64d8"}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.65 "Noto Sans KR",sans-serif;word-break:keep-all}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px}h1{font-size:1.5em;margin:0 0 4px}.meta{color:var(--mu);margin:0 0 24px;font-size:.9em}
.msg{display:flex;gap:12px;padding:12px 14px;margin:0 0 8px;background:var(--card);border:1px solid var(--bd);border-left:3px solid var(--c);border-radius:10px}
.msg.ooc{opacity:.85}.msg.whisper{border-style:dashed}
.p{width:44px;height:44px;flex:0 0 44px;border-radius:8px;object-fit:cover;object-position:top}.ph{display:grid;place-items:center;background:var(--bd);color:var(--mu);font-weight:700}
.b{flex:1;min-width:0}header{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap}header strong{color:var(--c)}header time{margin-left:auto;color:var(--mu);font-size:.8em}
.w{font-size:.8em;color:var(--mu)}.c img{max-width:100%;border-radius:6px}.c p{margin:.3em 0}.r{margin-top:6px;font-size:.9em;color:var(--ac)}
</style></head><body><main><h1>${esc(title)}</h1><p class="meta">${esc(game.world?.title ?? "")} · 메시지 ${list.length}개 · ${esc(new Date().toLocaleString("ko-KR"))} 내보냄</p>
${rows.join("\n")}
</main></body></html>`;
}

function safeName(s) {
  return s.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
}

function download(data, mime, filename) {
  const blob = new Blob([data], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
