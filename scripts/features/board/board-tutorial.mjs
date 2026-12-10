/**
 * 수사 보드 사용법 안내(튜토리얼). 왼쪽 아래 ? 버튼으로 연다.
 *  - 단계마다 보드의 실제 물건을 밝게 비추고(나머지는 어둡게), 옆 카드에 짧은 설명과 움직이는 예시를 보여 준다.
 *  - 예시는 보드 그림(assets/board)을 그대로 써서 실제로 서랍이 열리고 타자기에서 종이가 올라오는 모습을 반복한다.
 *  - 비추는 동안 실제 물건도 살짝 움직여(서랍이 들썩, 타자기가 탁탁) 어느 물건인지 알 수 있게 한다.
 *  - ← → 키로 넘기고 Esc로 닫는다.
 */

const CUR = `<i class="fa-solid fa-arrow-pointer cb-tut__cur"></i>`;
const NOTE = cls => `<i class="cb-tut__note ${cls}"></i>`;
const FOLDERS = `<i style="--c:#E6C46E"></i><i style="--c:#3478D4"></i><i style="--c:#B48A5A"></i><i style="--c:#D63A3A"></i><i style="--c:#E8D9A8"></i>`;

const STEPS = [
  {
    key: "view", title: "보드 둘러보기", target: [".cb-viewport"],
    text: "마우스 휠이나 오른쪽 아래 <b>+ −</b> 버튼으로 확대·축소하고, 빈 곳을 끌어 보드를 옮겨요. 가운데 <b>%</b> 버튼을 누르면 보드 전체가 한눈에 들어와요.",
    demo: `<div class="cb-tut__mini is-view"><div class="cb-tut__board">${NOTE("is-a")}${NOTE("is-b")}</div></div>${CUR}`
  },
  {
    key: "add", title: "메모·사진 붙이기", target: [".cb-toolbar [data-add]"],
    text: "위쪽 <b>메모</b>, <b>사진·지도</b> 버튼으로 카드를 보드에 붙여요. 카드는 끌어서 옮기고, 두 번 누르면 고치고, 오른쪽 클릭하면 압정·색 같은 메뉴가 나와요.",
    demo: `<div class="cb-tut__board is-full"><b class="cb-tut__btn"><i class="fa-solid fa-note-sticky"></i> 메모</b>${NOTE("is-slam")}</div>${CUR}`
  },
  {
    key: "string", title: "실로 단서 잇기", target: [".cb-cork"],
    text: "카드의 <b>압정을 끌어</b> 다른 카드에 놓으면 빨간 실로 이어져요. 실 위를 오른쪽 클릭하면 색을 바꾸거나 라벨을 달 수 있어요. 오른쪽 단추를 누른 채 실을 가로질러 그으면 실이 끊겨요.",
    demo: `<div class="cb-tut__board is-full">${NOTE("is-a is-pinned")}${NOTE("is-c is-pinned")}
      <svg viewBox="0 0 300 170" class="cb-tut__string"><path d="M72 46 Q150 120 222 78"/></svg></div>${CUR}`
  },
  {
    key: "drawer", title: "서류 캐비닛", target: [".cb-cabinet"], live: ".cb-drawer",
    text: "카드를 <b>서랍에 끌어 놓으면</b> 쏙 들어가 보관돼요. 서랍을 누르면 위에서 내려다본 서랍이 열리고, <b>아래로 끌거나 휠을 굴리면</b> 더 열려요. 파일철을 누르면 꺼내져요.",
    demo: `<div class="cb-tut__pair">
      <div class="cb-tut__panel is-stow"><i class="cb-tut__drawer"></i><i class="cb-tut__drawer is-2"></i>${NOTE("is-into")}<span>넣기</span></div>
      <div class="cb-tut__panel is-open"><div class="cb-tut__pull"><div class="cb-tut__inside">${FOLDERS}</div><i class="cb-tut__lip"></i></div><i class="cb-tut__cabtop"></i><span>열기</span></div>
    </div>${CUR}`
  },
  {
    key: "pile", title: "책상 위 서류 더미", target: [".cb-pile"], live: ".cb-pile",
    text: "서랍처럼 카드를 끌어 놓으면 책상 위에 쌓여요. 누르면 책상에 펼쳐 놓은 파일철들이 보이고, 하나를 누르면 꺼내져요.",
    demo: `<div class="cb-tut__pair">
      <div class="cb-tut__panel is-stow is-desk"><i class="cb-tut__tray"></i>${NOTE("is-into is-tray")}<span>넣기</span></div>
      <div class="cb-tut__panel is-spread is-desk">${FOLDERS}<span>펼쳐 보기</span></div>
    </div>${CUR}`
  },
  {
    key: "typewriter", title: "타자기로 서류 만들기", target: [".cb-typewriter"], live: ".cb-typewriter",
    text: "타자기를 누르면 인물·사건·장소 같은 양식을 골라 빈칸을 채워요. <b>출력</b>을 누르면 종이가 올라와 보드에 붙어요. 메모를 타자기에 끌어 놓으면 그 내용으로 서류가 만들어져요.",
    demo: `<div class="cb-tut__board is-desk"><i class="cb-tut__paper"></i><i class="cb-tut__tw"></i></div>${CUR}`
  },
  {
    key: "plaque", title: "사건 이름판", target: [".cb-plaque:not([hidden])", ".cb-toolbar [data-decor]"],
    text: "보드 위쪽 이름판을 누르면 사건 이름을 고쳐요. 이름판이 안 보이면 <b>꾸미기</b>에서 사건 이름을 적어 주세요.",
    demo: `<div class="cb-tut__board is-full"><b class="cb-tut__plaque"><span>등대지기 실종</span></b></div>${CUR}`
  },
  {
    key: "tools", title: "꾸미기와 도구", target: [".cb-toolbar button:not([data-add], [data-view])"],
    text: "<b>꾸미기</b>·<b>분위기</b>로 보드 재질과 방 분위기를 바꾸고, <b>그리기</b>로 동그라미·화살표를 그려요. <b>소품</b> 상자에서 전화기·머그컵·재떨이를 끌어 꺼내 놓고, <b>도장</b>은 카드에 쾅 찍고, <b>포인터</b>(또는 Q 키)는 모두에게 한 곳을 가리켜요. <b>찾기</b>로 카드를 검색하고, <b>Shift</b>+클릭·끌기로 여러 장을 골라 한꺼번에 옮기거나 떼요. 실수했으면 <b>Ctrl+Z</b>.",
    demo: `<div class="cb-tut__board is-full">${NOTE("is-b")}<i class="cb-tut__stamp">기밀</i><svg viewBox="0 0 300 170" class="cb-tut__ink"><ellipse cx="96" cy="78" rx="62" ry="44"/></svg><i class="cb-tut__ping"></i></div>`
  },
  {
    key: "handout", title: "핸드아웃 붙이기", target: [".cb-cork"],
    text: "Foundry 사이드바의 저널·아이템·액터를 보드에 <b>끌어 놓으면</b> 핸드아웃 카드가 돼요. 카드를 누르면 원래 문서가 열려요.",
    demo: `<div class="cb-tut__board is-full"><div class="cb-tut__side"><i></i><i class="is-drag"><b class="fa-solid fa-book-open"></b></i><i></i><i></i></div>${NOTE("is-hand")}</div>${CUR}`
  }
];

let state = null;   // { root, el, i, live, fit }

const rectOf = (root, sels) => {
  for (const sel of sels) {
    const els = [...root.querySelectorAll(sel)].filter(e => e.offsetParent !== null);
    if (!els.length) continue;
    const rs = els.map(e => e.getBoundingClientRect());
    return { el: els[0], l: Math.min(...rs.map(r => r.left)), t: Math.min(...rs.map(r => r.top)), r: Math.max(...rs.map(r => r.right)), b: Math.max(...rs.map(r => r.bottom)) };
  }
  return null;
};

function place() {
  if (!state) return;
  const { root, el, i } = state;
  const step = STEPS[i];
  const box = root.getBoundingClientRect();
  const spot = el.querySelector(".cb-tut__spot"), card = el.querySelector(".cb-tut__card");
  const hit = rectOf(root, step.target);
  const pad = 8;
  let s = hit ? { l: hit.l - box.left - pad, t: hit.t - box.top - pad, w: hit.r - hit.l + pad * 2, h: hit.b - hit.t + pad * 2 } : { l: box.width / 2, t: box.height / 2, w: 0, h: 0 };
  // 보드 창 밖으로 나가지 않게
  const l = Math.max(4, s.l), t = Math.max(4, s.t);
  s = { l, t, w: Math.min(box.width - 4, s.l + s.w) - l, h: Math.min(box.height - 4, s.t + s.h) - t };
  Object.assign(spot.style, { left: `${s.l}px`, top: `${s.t}px`, width: `${s.w}px`, height: `${s.h}px` });
  const cw = card.offsetWidth, ch = card.offsetHeight, gap = 16;
  const fits = {
    right: box.width - (s.l + s.w) - gap >= cw, left: s.l - gap >= cw,
    below: box.height - (s.t + s.h) - gap >= ch, above: s.t - gap >= ch
  };
  let x, y;
  if (fits.right) { x = s.l + s.w + gap; y = s.t + s.h / 2 - ch / 2; }
  else if (fits.left) { x = s.l - gap - cw; y = s.t + s.h / 2 - ch / 2; }
  else if (fits.below) { x = s.l + s.w / 2 - cw / 2; y = s.t + s.h + gap; }
  else if (fits.above) { x = s.l + s.w / 2 - cw / 2; y = s.t - gap - ch; }
  else { x = (box.width - cw) / 2; y = box.height - ch - 24; }   // 큰 영역은 그 위에 띄운다
  card.style.left = `${Math.max(8, Math.min(box.width - cw - 8, x))}px`;
  card.style.top = `${Math.max(8, Math.min(box.height - ch - 8, y))}px`;
}

function show(i) {
  if (!state) return;
  state.i = i = Math.max(0, Math.min(STEPS.length - 1, i));
  const step = STEPS[i], { root, el } = state;
  state.live?.classList.remove("is-tut-live");
  root.querySelectorAll(".is-tut-focus").forEach(e => e.classList.remove("is-tut-focus"));
  const hit = rectOf(root, step.target);
  if (hit && !hit.el.matches(".cb-viewport, .cb-cork")) root.querySelectorAll(step.target.join(",")).forEach(e => e.classList.add("is-tut-focus"));
  state.live = step.live ? root.querySelector(step.live) : null;
  state.live?.classList.add("is-tut-live");
  const card = el.querySelector(".cb-tut__card");
  card.dataset.step = step.key;
  card.querySelector(".cb-tut__count").textContent = `${i + 1} / ${STEPS.length}`;
  card.querySelector(".cb-tut__title").textContent = step.title;
  card.querySelector(".cb-tut__text").innerHTML = step.text;
  card.querySelector(".cb-tut__demo").innerHTML = step.demo;
  card.querySelector(".cb-tut__demo").dataset.demo = step.key;
  card.querySelector("[data-tut-prev]").disabled = i === 0;
  const next = card.querySelector("[data-tut-next]");
  next.innerHTML = i === STEPS.length - 1 ? `<i class="fa-solid fa-check"></i> 다 봤어요` : `다음 <i class="fa-solid fa-chevron-right"></i>`;
  card.querySelector(".cb-tut__dots").innerHTML = STEPS.map((_, k) => `<i class="${k === i ? "is-on" : ""}"></i>`).join("");
  requestAnimationFrame(place);
}

export function closeTutorial() {
  if (!state) return;
  const { root, el, onKey, ro } = state;
  state.live?.classList.remove("is-tut-live");
  root.querySelectorAll(".is-tut-focus").forEach(e => e.classList.remove("is-tut-focus"));
  root.ownerDocument.removeEventListener("keydown", onKey, true);
  ro?.disconnect();
  el.remove();
  state = null;
}

/** root: .crafter-board, fit: 보드 전체 보기 함수 */
export function openTutorial(root, { fit } = {}) {
  if (state) closeTutorial();
  fit?.();
  const el = root.ownerDocument.createElement("div");
  el.className = "cb-tut";
  el.innerHTML = `<div class="cb-tut__spot"></div>
    <div class="cb-tut__card" role="dialog" aria-label="수사 보드 사용법">
      <div class="cb-tut__head"><span class="cb-tut__count"></span><b class="cb-tut__title"></b>
        <button type="button" data-tut-close title="닫기 (Esc)"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="cb-tut__demo"></div>
      <p class="cb-tut__text"></p>
      <div class="cb-tut__foot"><div class="cb-tut__dots"></div>
        <button type="button" data-tut-prev><i class="fa-solid fa-chevron-left"></i> 이전</button>
        <button type="button" data-tut-next></button></div>
    </div>`;
  root.append(el);
  const onKey = ev => {
    if (ev.key === "Escape") { ev.stopPropagation(); ev.preventDefault(); closeTutorial(); }
    else if (ev.key === "ArrowRight") { ev.preventDefault(); show(state.i + 1); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); show(state.i - 1); }
  };
  root.ownerDocument.addEventListener("keydown", onKey, true);
  el.addEventListener("click", ev => {
    if (ev.target.closest("[data-tut-close]")) return closeTutorial();
    if (ev.target.closest("[data-tut-prev]")) return show(state.i - 1);
    if (ev.target.closest("[data-tut-next]")) return state.i === STEPS.length - 1 ? closeTutorial() : show(state.i + 1);
    const dot = ev.target.closest(".cb-tut__dots i");
    if (dot) return show([...dot.parentNode.children].indexOf(dot));
  });
  el.addEventListener("pointerdown", ev => ev.stopPropagation());
  el.addEventListener("wheel", ev => { ev.stopPropagation(); ev.preventDefault(); }, { passive: false });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { fit?.(); place(); }) : null;
  ro?.observe(root);
  state = { root, el, i: 0, live: null, fit, onKey, ro };
  show(0);
}
