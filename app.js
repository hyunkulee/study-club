"use strict";
(() => {
  const C = window.STUDY_CONFIG;
  const $ = (id) => document.getElementById(id);
  const [book, left, right, cover] = ["book", "left", "right", "cover"].map($);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const wait = (ms) => new Promise((r) => setTimeout(r, calm.matches ? 0 : ms));

  /* 텍스트는 항상 textContent 로만 넣는 요소 생성기 */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat().filter((x) => x != null && x !== false));
    return el;
  }

  /* ── 상태: 본사와 지사 입력은 서로 섞이지 않도록 따로 보관 ── */
  const STEPS = ["속표지", "모집 안내", "소속 선택", "신청서 작성", "입력 내용 확인", "신청 완료"];
  const COVER = -1, TITLE = 0, NOTICE = 1, TYPE = 2, FORM = 3, REVIEW = 4, DONE = 5;
  const state = {
    type: null,
    hq: { name: "", department: "" },
    branch: { branch: "", team: "", leader: "", members: Array(Math.max(1, (C.team.min || 2) - 1)).fill("") },
    consent: false,
  };
  let current = COVER, finished = false, savedAt = null;
  let submission = { body: "", key: "" };

  const clean = (s) => s.normalize("NFC").replace(/\s+/g, " ").trim();
  const key = (s) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();
  const isClosed = () => C.deadline && Date.now() > Date.parse(C.deadline);
  const isReady = () => C.supabase.url && C.supabase.publishableKey;
  const day = (d) => new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul" }).format(d);

  /* 대표자를 1번으로 두고 빈칸과 대표자 중복을 뺀 최종 명단 */
  function roster() {
    const b = state.branch, lead = clean(b.leader);
    const rest = b.members.map(clean).filter((m) => m && key(m) !== key(lead));
    return lead ? [lead, ...rest] : rest;
  }

  function problems() {
    const e = {};
    if (state.type === "hq") {
      if (!clean(state.hq.name)) e.name = "이름을 입력해 주세요.";
      if (!clean(state.hq.department)) e.department = "부서를 입력해 주세요.";
    } else {
      const b = state.branch, { min, max } = C.team, seen = new Set([key(b.leader)]);
      if (!clean(b.branch)) e.branch = "지사명을 입력해 주세요.";
      if (!clean(b.team)) e.team = "팀명을 입력해 주세요.";
      if (!clean(b.leader)) e.leader = "대표자 이름을 입력해 주세요.";
      b.members.forEach((m, i) => {
        const k = key(m);
        if (!k) return;
        if (seen.has(k)) e["m" + i] = k === key(b.leader) ? "대표자는 이미 명단에 있습니다." : "이미 명단에 있는 이름입니다.";
        seen.add(k);
      });
      const n = roster().length;
      if (min && n < min) e.count = `팀은 대표자를 포함해 ${min}명 이상이어야 합니다.`;
      if (max && n > max) e.count = `팀은 대표자를 포함해 ${max}명까지 신청할 수 있습니다.`;
    }
    return e;
  }

  /* ── 각 페이지 ─────────────────────────────────────────── */
  const heading = (...t) => h("h2", { tabindex: "-1" }, ...t);
  const run = (n) => h("div", { class: "run" },
    h("button", { type: "button", onclick: () => history.back() }, n === NOTICE ? "‹ 표지로" : "‹ 이전"),
    h("span", {}, `${n} / 4`));
  const headpiece = () => h("img", { class: "head", src: "assets/head.webp", alt: "", width: 1000, height: 400 });
  const crew = [C.team.min && `${C.team.min}명 이상`, C.team.max && `${C.team.max}명 이하`].filter(Boolean).join(", ");
  const button = (label, onclick) => h("button", { type: onclick ? "button" : "submit", class: "btn", onclick }, h("span", {}, label));

  const pages = {
    [TITLE]: () => h("section", { class: "sheet titlepage" },
      headpiece(), h("p", { class: "latin", lang: "en" }, "Ex Libris"),
      heading(C.titlePage.map((t, i) => h("span", { class: "write", style: `--d:${i * 0.7}s;--t:1s` }, t)))),

    [NOTICE]: () => {
      const N = C.notice, closed = isClosed();
      const items = [...N.items, ...(crew ? [["지사 팀 인원", "대표자 포함 " + crew]] : []), ["모집 마감", C.deadline ? day(new Date(C.deadline)) : "추후 안내"]];
      const t = 0.3 + N.inkLines.length * 0.9;
      return h("section", { class: "sheet notice" }, run(NOTICE), headpiece(), heading(N.title),
        h("p", { class: "hand" }, N.inkLines.map((l, i) => h("span", { class: "write", style: `--d:${0.3 + i * 0.9}s` }, l))),
        h("p", { class: "rise", style: `--d:${t}s` }, N.body),
        h("dl", { class: "facts rise", style: `--d:${t + 0.2}s` }, items.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
        h("div", { class: "foot" }, closed ? h("p", { class: "note" }, "모집이 마감되었습니다. 관심을 가져 주셔서 감사합니다.")
          : button("신청하러 가기", () => go(TYPE))));
    },

    [TYPE]: () => {
      const pick = (type) => async () => { state.type = type; state.consent = false; go(FORM); };
      const choice = (type, name, desc, paths) => {
        const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><path d="${paths}"/></svg>`, "image/svg+xml").documentElement;
        return h("button", { type: "button", class: "choice", onclick: pick(type) }, h("span", { class: "tome" }, svg, h("b", {}, name)), h("small", {}, desc));
      };
      return h("section", { class: "sheet" }, run(TYPE), heading("어느 소속에서 신청하시나요?"),
        h("div", { class: "choices" },
          choice("hq", "① 본사", "개인으로 신청합니다", "M24 13C19 9 12 8 5 10v27c7-2 14-1 19 3 5-4 12-5 19-3V10c-7-2-14-1-19 3zM24 13v27M10 17c3-.5 6 0 9 1.500M10 23c3-.5 6 0 9 1.500M29 18.500c3-1.500 6-2 9-1.500M29 24.500c3-1.500 6-2 9-1.500"),
          choice("branch", "② 지사", "팀으로 신청합니다", "M8 33h31v8H8a4 4 0 0 1 0-8zM11 37h28M6 24h30a4 4 0 0 1 0 8H6zM6 28h28M12 15h30v8H12a4 4 0 0 1 0-8zM15 19h27M14 7l22-1 .5 8-22 1z")));
    },

    [FORM]: () => (state.type === "hq" ? hqForm() : branchForm()),
    [REVIEW]: review,
    [DONE]: done,
  };

  function field(id, label, obj, prop, props = {}) {
    const err = h("p", { class: "err", id: id + "-err" });
    const input = h("input", { id, name: id, type: "text", autocomplete: "off", required: true, "aria-describedby": id + "-err", ...props });
    input.value = obj[prop];
    input.addEventListener("input", () => { obj[prop] = input.value; mark(input, err, ""); });
    return h("div", { class: "field" }, h("label", { for: id }, label), input, err);
  }
  function mark(input, err, text) {
    err.textContent = text;
    text ? input.setAttribute("aria-invalid", "true") : input.removeAttribute("aria-invalid");
  }

  /* 오류를 표시하고, 문제가 없으면 확인 페이지로 이동 */
  function submitForm(ev) {
    ev.preventDefault();
    const e = problems(), form = ev.currentTarget;
    form.querySelectorAll("input").forEach((i) => { const p = $(i.id + "-err"); if (p) mark(i, p, e[i.id] || ""); });
    const count = $("count-err");
    if (count) count.textContent = e.count || "";
    if (!Object.keys(e).length) return go(REVIEW);
    (form.querySelector("[aria-invalid]") || $("add")).focus();
  }

  function hqForm() {
    return h("form", { class: "sheet", novalidate: true, onsubmit: submitForm }, run(FORM),
      heading("본사 개인 신청서"), h("p", { class: "lead" }, "이름과 부서를 적어 주세요."),
      field("name", "이름", state.hq, "name", { maxlength: 50, autocomplete: "name", enterkeyhint: "next" }),
      field("department", "부서", state.hq, "department", { maxlength: 80, enterkeyhint: "done" }),
      h("div", { class: "foot" }, button("입력 내용 확인")));
  }

  function branchForm() {
    const b = state.branch, list = h("ol", { class: "roster" }), count = h("span", { class: "count", role: "status" });
    const lead = h("span", { class: "nm" }), note = h("p", { class: "hint", role: "status" });
    const refresh = () => {
      lead.textContent = clean(b.leader) || "—";
      count.textContent = `팀원 수 ${roster().length}명 (대표자 포함)`;
      if ($("count-err") && !problems().count) $("count-err").textContent = "";
    };
    const check = () => {
      const e = problems();
      b.members.forEach((_, i) => { if ($("m" + i)) mark($("m" + i), $(`m${i}-err`), e["m" + i] || ""); });
    };
    const draw = (focus) => {
      list.replaceChildren(
        h("li", { class: "fixed" }, h("span", { class: "no" }, "1"), lead, h("em", {}, "대표자")),
        ...b.members.map((m, i) => {
          const input = h("input", { id: "m" + i, type: "text", maxlength: 50, autocomplete: "off", enterkeyhint: "next", placeholder: "팀원 이름", "aria-label": `팀원 ${i + 2} 이름`, "aria-describedby": `m${i}-err` });
          input.value = m;
          input.addEventListener("input", () => { b.members[i] = input.value; mark(input, $(`m${i}-err`), ""); refresh(); });
          input.addEventListener("change", check);
          input.addEventListener("keydown", (e) => {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            check();
            if (input.hasAttribute("aria-invalid")) return;
            if (i + 1 < b.members.length) $("m" + (i + 1)).focus(); else if (clean(input.value)) add();
          });
          return h("li", { class: "field", style: "margin:0" }, h("span", { class: "no" }, String(i + 2)), input,
            h("button", { type: "button", class: "del", "aria-label": `팀원 ${i + 2} 삭제`, onclick: () => { b.members.splice(i, 1); draw(); $("add").focus(); } }, "×"),
            h("p", { class: "err", id: `m${i}-err` }));
        }));
      refresh(); check();
      if (focus != null) $("m" + focus).focus();
    };
    const add = () => { b.members.push(""); draw(b.members.length - 1); };

    const leader = field("leader", "팀 대표자 이름", b, "leader", { maxlength: 50, enterkeyhint: "next" });
    const li = leader.querySelector("input");
    li.addEventListener("input", refresh);
    li.addEventListener("change", () => {
      const k = key(b.leader), kept = b.members.filter((m) => !k || key(m) !== k);
      note.textContent = "";
      if (kept.length < b.members.length) {
        b.members = kept;
        note.textContent = `${clean(b.leader)} 님을 명단에서 대표자로 옮겼습니다.`;
        draw();
      }
    });
    draw();
    return h("form", { class: "sheet", novalidate: true, onsubmit: submitForm,
        onkeydown: (e) => { // 마지막 칸 이전에 Enter 로 제출되지 않게
          if (e.key === "Enter" && !e.isComposing && ["branch", "team", "leader"].includes(e.target.id)) {
            e.preventDefault(); ({ branch: $("team"), team: $("leader"), leader: $("m0") || $("add") })[e.target.id].focus();
          } } }, run(FORM),
      heading("지사 팀 신청서"), h("p", { class: "lead" }, "대표자 한 분이 팀 전체를 신청합니다." + (crew ? ` 팀 인원은 대표자를 포함해 ${crew}입니다.` : "")),
      field("branch", "지사명", b, "branch", { maxlength: 80, placeholder: "예: 부산지사", enterkeyhint: "next" }),
      field("team", "팀명", b, "team", { maxlength: 80, placeholder: "예: 북적북적", enterkeyhint: "next" }),
      leader,
      h("div", { class: "field" }, h("div", { class: "bar" }, h("span", { class: "legend" }, "팀원 명단"), count), list,
        h("button", { type: "button", class: "add", id: "add", onclick: add }, "+ 팀원 추가"),
        h("p", { class: "err", id: "count-err", role: "alert" }), note,
        h("p", { class: "hint" }, "이름이 같은 팀원은 ‘김철수B’처럼 구분해 적어 주세요.")),
      h("div", { class: "foot" }, button("입력 내용 확인")));
  }

  function review() {
    const hq = state.type === "hq", P = C.privacy, team = hq ? [] : roster();
    const rows = hq
      ? [["신청 유형", "본사 개인"], ["이름", clean(state.hq.name)], ["부서", clean(state.hq.department)]]
      : [["신청 유형", "지사 팀"], ["지사명", clean(state.branch.branch)], ["팀명", clean(state.branch.team)], ["대표자", team[0]],
         ["팀원 명단", h("ol", {}, team.map((m, i) => h("li", {}, `${i + 1}. ${m}`)))], ["팀원 수", `${team.length}명`]];
    const box = h("input", { type: "checkbox", id: "consent" });
    box.checked = state.consent;
    box.addEventListener("change", () => { state.consent = box.checked; err.textContent = ""; });
    const err = h("p", { class: "err", role: "alert" });
    const btn = button(hq ? "스터디그룹 신청하기" : "우리 팀 신청하기", async () => {
      if (!state.consent) { err.textContent = "개인정보 수집·이용에 동의해 주세요."; return box.focus(); }
      const label = btn.firstChild, text = label.textContent;
      err.textContent = ""; btn.disabled = true; label.textContent = "신청서를 보내는 중…";
      try {
        await save();
        savedAt = new Date(); finished = true;
        go(DONE);
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false; label.textContent = text;
      }
    });
    return h("section", { class: "sheet" }, run(REVIEW), heading("이대로 신청할까요?"),
      h("dl", { class: "facts" }, rows.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
      !hq && !C.team.min && team.length === 1 && h("p", { class: "note", style: "margin-top:16px" }, "아직 대표자 한 분만 있습니다. 함께할 팀원이 있다면 이전으로 돌아가 추가해 주세요."),
      h("div", { class: "privacy" }, h("p", {}, h("b", {}, "개인정보 수집·이용 안내")),
        h("p", {}, `수집 항목: ${hq ? "이름, 부서" : "지사명, 팀명, 대표자와 팀원 이름"}, 신청 일시`),
        h("p", {}, `이용 목적: ${P.purpose}`),
        h("p", {}, `보유 기간: 신청일부터 ${P.retentionDays}일`),
        h("p", {}, `동의하지 않을 수 있으나, 이 경우 신청이 어렵습니다. 문의: ${P.contact}`)),
      h("label", { class: "consent", for: "consent" }, box, h("span", {}, hq ? "개인정보 수집·이용에 동의합니다. (필수)" : "팀원에게 위 내용을 알리고 동의를 받았으며, 개인정보 수집·이용에 동의합니다. (필수)")),
      err, h("div", { class: "foot" }, btn));
  }

  function done() {
    const hq = state.type === "hq", name = hq ? clean(state.hq.name) : clean(state.branch.team);
    const [a, b] = hq ? ["스터디그룹 신청이 완료되었습니다.", "함께 배우고 성장할 시간을 기대합니다."]
      : ["팀 신청이 완료되었습니다.", "함께 읽고 나누는 특별한 여정을 응원합니다."];
    const flourish = new DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 30" aria-hidden="true"><path pathLength="1" d="M6 14C60 4 150 2 200 9 150 8 90 14 62 24c30-8 66-9 92-4"/></svg>', "image/svg+xml").documentElement;
    return h("section", { class: "sheet done" }, h("div", { class: "ribbon" }), heading(a), h("p", { class: "lead" }, b),
      h("div", { class: "sign" }, h("span", { class: "write name" }, name), flourish,
        h("div", { class: "track", "aria-hidden": "true" }, h("img", { src: "assets/quill.webp", alt: "" }))),
      h("img", { class: "seal", src: "assets/seal.webp", alt: "봉인 도장" }),
      h("p", { class: "when" }, `${day(savedAt)} 접수`));
  }

  /* ── 저장: 서버가 신청 번호(uuid)를 돌려줄 때만 성공으로 처리 ── */
  const MESSAGES = {
    DEADLINE_PASSED: "모집이 마감되어 신청할 수 없습니다.",
    DUPLICATE_APPLICATION: () => state.type === "hq"
      ? "같은 이름과 부서로 이미 접수된 신청이 있습니다. 동명이인이라면 이름 뒤에 B를 붙여 주세요."
      : "같은 지사에 같은 팀명으로 이미 접수된 신청이 있습니다. 다른 팀이라면 팀명을 바꿔 주세요.",
    DUPLICATE_MEMBER: "팀원 명단에 같은 이름이 있습니다. 이전으로 돌아가 확인해 주세요.",
    TEAM_TOO_SMALL: "팀 인원이 최소 기준보다 적습니다.",
    TEAM_TOO_LARGE: "팀 인원이 최대 기준보다 많습니다.",
    INVALID_INPUT: "입력 내용을 다시 확인해 주세요.",
    CONSENT_REQUIRED: "개인정보 수집·이용에 동의해 주세요.",
  };
  async function save() {
    if (!isReady()) throw new Error("아직 접수 준비 중입니다. 신청이 저장되지 않았습니다.");
    if (isClosed()) throw new Error(MESSAGES.DEADLINE_PASSED);
    const hq = state.type === "hq", b = state.branch;
    const data = hq
      ? { p_name: clean(state.hq.name), p_department: clean(state.hq.department), p_consent: true }
      : { p_branch: clean(b.branch), p_team: clean(b.team), p_leader: clean(b.leader), p_members: roster(), p_consent: true };
    // 같은 내용을 다시 보낼 때는 같은 키를 써서 두 번 저장되지 않게 합니다.
    const body = JSON.stringify([state.type, data]);
    if (submission.body !== body) submission = { body, key: uuid() };

    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    let res, out;
    try {
      res = await fetch(`${C.supabase.url}/rest/v1/rpc/${hq ? "studyclub_submit_hq" : "studyclub_submit_branch"}`, {
        method: "POST", signal: ctl.signal,
        headers: { apikey: C.supabase.publishableKey, "Content-Type": "application/json" },
        body: JSON.stringify({ p_key: submission.key, ...data }),
      });
      out = await res.json();
    } catch {
      throw new Error("저장 여부를 확인하지 못했습니다. 연결을 확인하고 다시 눌러 주세요. 다시 눌러도 중복 접수되지 않습니다.");
    } finally { clearTimeout(timer); }
    if (res.ok && typeof out === "string" && out.length === 36) return;
    const m = MESSAGES[out && out.message];
    throw new Error((typeof m === "function" ? m() : m) || "신청이 저장되지 않았습니다. 잠시 후 다시 시도해 주세요.");
  }
  function uuid() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const s = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return s.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  }

  /* ── 책장 넘기기와 이동 ─────────────────────────────────── */
  const toc = (n) => h("div", { class: "toc" },
    h("div", { class: "plate" }, h("img", { src: "assets/plate.webp", alt: "", width: 860, height: 1120 }), h("i")),
    h("ol", {}, STEPS.slice(1).map((t, i) => {
      const s = i + 1, past = s < n && !finished;
      return h("li", {}, h("button", { type: "button", disabled: !past, "aria-current": s === n ? "step" : null,
        onclick: () => history.go(s - current) }, t));
    })));

  const ended = (el, ms) => new Promise((r) => { // animationend 를 놓쳐도 멈추지 않게
    const t = setTimeout(r, ms);
    el.addEventListener("animationend", (e) => { if (e.target === el) { clearTimeout(t); r(); } });
  });

  /* 종이가 말리며 넘어가는 움직임.
     오른쪽 아래 모서리부터 들려 접히는 선이 왼쪽으로 이동하고, 접힌 부분은 그 선에 비친 뒷면으로 보입니다.
     자르기와 이동이 어긋나 보이지 않도록 네 요소를 한 프레임 안에서 함께 갱신합니다. */
  function curl({ top, rear, fold, cast }, W, H, ms, forward) {
    const px = (n) => n.toFixed(2) + "px", poly = (...pts) => `polygon(${pts.map(([x, y]) => px(x) + " " + px(y)).join(",")})`;
    const L = H * 3;
    fold.style.height = cast.style.height = px(L);
    const draw = (t) => {
      const e = t * t * (3 - 2 * t); // 천천히 들려 부드럽게 내려앉음
      const b = W * (1 - e), k = 0.36 * (1 - e) + 1e-4, x0 = b + H * k; // 접힌 선: (x0,0)–(b,H)
      const nx = 1 / Math.hypot(1, k), ny = k * nx;
      const x = Math.min(x0, W), y = x0 > W ? H - (W - b) / k : 0;
      const c = 2 * nx * nx - 1, s = 2 * nx * ny, depth = Math.min(1, (W - b) / 60, b / 50);
      top.style.clipPath = poly([0, 0], [x, 0], [x, y], [b, H], [0, H]);
      rear.style.clipPath = poly([W - x, y], [0, y], [0, H], [W - b, H]);
      rear.style.transform = `matrix(${c},${s},${-s},${c},${-W * c + 2 * nx * nx * b + s * H},${-s * (W - b) + 2 * ny * ny * H})`;
      fold.style.transform = `translate(${px(W - b)},${px(H)}) rotate(${Math.atan2(ny, -nx)}rad) translateY(${px(-L / 2)})`;
      cast.style.transform = `translate(${px(b)},${px(H)}) rotate(${Math.atan2(ny, nx)}rad) translateY(${px(-L / 2)})`;
      fold.style.opacity = cast.style.opacity = depth;
    };
    draw(forward ? 0 : 1);
    return new Promise((done) => {
      let start;
      const step = (now) => {
        start ??= now;
        const t = Math.min(1, (now - start) / ms);
        draw(forward ? t : 1 - t);
        t < 1 ? requestAnimationFrame(step) : done();
      };
      requestAnimationFrame(step);
      setTimeout(done, ms + 1500); // 화면이 가려져 프레임이 멈춰도 다음으로 진행
    });
  }

  async function turn(n) {
    const next = pages[n](), forward = n > current, old = right.firstElementChild;
    if (scrollY > 0) scrollTo(0, 0);
    right.inert = left.inert = true;
    if (!calm.matches) {
      const top = h("div", { class: "page right" }), rear = h("div", { class: "page left" }, toc(forward ? n : current));
      const s1 = h("div", { class: "strip" }), s2 = h("div", { class: "strip" });
      rear.append(s2);
      const layer = h("div", { class: "curl", "aria-hidden": "true" }, h("div", { class: "under" }, s1), top, h("div", { class: "flap" }, rear));
      layer.inert = true;
      (forward ? old : next).classList.add("still"); // 이미 쓰인 글씨가 다시 써지지 않게
      if (forward) old.style.cssText = `flex:none;height:${old.offsetHeight}px`; // 새 쪽 높이에 따라 밀리지 않게
      book.classList.add("turning");
      if (forward) { top.append(old); right.replaceChildren(next); } else { top.append(next); left.replaceChildren(toc(n)); }
      book.append(layer);
      await curl({ top, rear, fold: s2, cast: s1 }, layer.offsetWidth, layer.offsetHeight, innerWidth < 980 ? 900 : 1100, forward);
      if (!forward) right.replaceChildren(next);
      layer.remove();
      book.classList.remove("turning");
    } else right.replaceChildren(next);
    left.replaceChildren(toc(n));
    current = n;
    right.inert = left.inert = false;
    right.querySelector("h2").focus({ preventScroll: true });
  }

  async function openBook() {
    right.replaceChildren(pages[TITLE]()); left.replaceChildren(toc(TITLE));
    document.body.classList.add("away");
    book.classList.remove("closed"); book.classList.add("opening");
    cover.inert = true;
    if (!calm.matches) await ended(cover, 2100);
    book.classList.replace("opening", "open");
    current = TITLE;
    await wait(1500);
    await turn(NOTICE);
  }
  async function closeBook() {
    right.inert = true;
    scrollTo(0, 0);
    book.classList.replace("open", "closing");
    document.body.classList.remove("away");
    if (!calm.matches) await ended(cover, 1500);
    book.classList.replace("closing", "closed");
    current = COVER; cover.inert = false;
    $("open").focus({ preventScroll: true });
  }

  let queue = Promise.resolve();
  function show(n) {
    queue = queue.then(() => {
      if (n >= FORM && !state.type) n = TYPE;
      if (n === REVIEW && Object.keys(problems()).length) n = FORM;
      if (n === DONE && !finished) n = REVIEW;
      if (n === current) return;
      if (n === COVER) return closeBook();
      return current === COVER ? openBook() : turn(n);
    });
    return queue;
  }
  let moving = false;
  async function go(n) {
    if (moving) return;
    moving = true;
    await wait(300); // 잉크가 번질 시간
    history[n === DONE ? "replaceState" : "pushState"]({ s: n }, "");
    await show(n);
    moving = false;
  }
  addEventListener("popstate", (e) => {
    if (finished) { history.replaceState({ s: COVER }, ""); return location.reload(); }
    show(e.state ? e.state.s : COVER);
  });

  /* 버튼을 누른 자리에서 잉크가 번지는 효과 */
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".btn,.choice,.plaque");
    const host = b && (b.querySelector(".tome") || b);
    if (!b || calm.matches) return;
    const r = host.getBoundingClientRect(), k = e.detail === 0;
    const blot = h("i", { class: "blot", style: `left:${k ? r.width / 2 : e.clientX - r.left}px;top:${k ? r.height / 2 : e.clientY - r.top}px` });
    host.append(blot);
    blot.addEventListener("animationend", () => blot.remove());
  }, true);

  /* ── 시작 ──────────────────────────────────────────────── */
  $("coverTitle").append(...C.cover.title.map((t) => h("span", {}, t)));
  $("open").append(C.cover.button);
  $("open").addEventListener("click", () => go(NOTICE));
  document.querySelector(".motes").append(...Array.from({ length: 9 }, (_, i) =>
    h("i", { style: `left:${(i * 37 + 8) % 96}%;top:${35 + ((i * 23) % 55)}%;animation-delay:${-i * 1.7}s;animation-duration:${11 + (i % 4) * 2}s` })));
  history.replaceState({ s: COVER }, "");
})();
