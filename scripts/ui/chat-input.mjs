/**
 * 채팅 입력란 어댑터.
 * v13: <textarea id="chat-message">
 * v14: <prose-mirror id="chat-message"> 안의 .ProseMirror 편집 영역 (인라인 ProseMirror 편집기)
 * 두 경우 모두 같은 방식으로 글을 읽고 쓰도록 감싼다.
 */

const ROOT_SEL = "#chat-message, .chat-form textarea, textarea[name='chat-message'], .chat-form prose-mirror";

/** 화면에 있는 채팅 입력란들 (팝아웃 채팅 포함) */
export function chatInputRoots() {
  return [...new Set(document.querySelectorAll(ROOT_SEL))];
}

/** 이벤트 대상이 채팅 입력란(또는 그 안)이면 입력란 뿌리 요소를 돌려준다 */
export function chatInputRoot(el) {
  if (!(el instanceof Element)) return null;
  if (el.closest(".crafter-center, .crafter-window, #crafter-dock")) return null;
  return el.closest(ROOT_SEL);
}

const editorOf = root => root instanceof HTMLTextAreaElement ? null
  : (root.matches(".ProseMirror") ? root : root.querySelector(".ProseMirror, [contenteditable='true']"));

/** 입력란을 textarea처럼 다루는 얇은 포장 */
export function chatInput(elOrRoot) {
  const root = chatInputRoot(elOrRoot) ?? (elOrRoot?.matches?.(ROOT_SEL) ? elOrRoot : null);
  if (!root) return null;
  if (root instanceof HTMLTextAreaElement) {
    return {
      root, kind: "textarea", target: root,
      get value() { return root.value; },
      set value(v) { root.value = v; },
      focus() { root.focus(); root.setSelectionRange(root.value.length, root.value.length); }
    };
  }
  const editor = editorOf(root);
  if (!editor) return null;
  return {
    root, kind: "prosemirror", target: editor,
    get value() { return (editor.innerText ?? editor.textContent ?? "").replace(/\n$/, ""); },
    set value(v) {
      // ProseMirror는 DOM 변화를 감지해 자기 상태에 반영한다
      editor.replaceChildren(...String(v).split("\n").map(line => {
        const p = document.createElement("p");
        if (line) p.textContent = line; else p.append(document.createElement("br"));
        return p;
      }));
    },
    focus() {
      editor.focus();
      const sel = window.getSelection?.();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };
}

/** 입력란을 붙일 바깥 상자 (설정 버튼·입력 중 표시줄 위치) */
export function chatInputBox(root) {
  return root.closest("form, .chat-form") ?? root.parentElement;
}

/** "<p>/ㄱ 1d100</p>" 처럼 HTML로 온 채팅 글에서 앞뒤 <p>를 벗긴다 */
export function splitParagraph(message) {
  const m = /^(\s*<p>)([\s\S]*?)(<\/p>\s*)$/.exec(String(message ?? ""));
  return m && !/<p>/.test(m[2]) ? { pre: m[1], body: m[2], post: m[3] } : { pre: "", body: String(message ?? ""), post: "" };
}
