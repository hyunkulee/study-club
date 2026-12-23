"use strict";
(() => {
  const C = window.STUDY_CONFIG;
  const $ = (id) => document.getElementById(id);
  const [hero, main, page] = ["hero", "main", "page"].map($);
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
  const HERO = 0, NOTICE = 1, TYPE = 2, FORM = 3, REVIEW = 4, DONE = 5;
  const state = {
    type: null,
    hq: { name: "", department: "" },
    branch: { branch: "", team: "", leader: "", members: Array(Math.max(1, (C.team.min || 2) - 1)).fill("") },
    consent: false,
    code: "",
  };
  let current = HERO, finished = false, savedAt = null;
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
      if (n < 2) e.count = "대표자 외에 팀원을 한 명 이상 추가해 주세요.";
      if (min && n < min) e.count = `팀은 대표자를 포함해 ${min}명 이상이어야 합니다.`;
      if (max && n > max) e.count = `팀은 대표자를 포함해 ${max}명까지 신청할 수 있습니다.`;
    }
    return e;
  }

  /* ── 각 페이지 ─────────────────────────────────────────── */
  const svg = (markup) => new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
  const heading = (text) => h("h2", { tabindex: "-1" }, text);
  const run = (n) => h("div", { class: "run" },
    h("button", { type: "button", onclick: () => history.back() }, n === NOTICE ? "‹ 첫 화면" : "‹ 이전"),
    h("span", {}, `${n} / 4`));
  const crew = [C.team.min && `${C.team.min}명 이상`, C.team.max && `${C.team.max}명 이하`].filter(Boolean).join(", ");
  const button = (label, onclick) => h("button", { type: onclick ? "button" : "submit", class: "btn", onclick }, h("span", {}, label));

  const pages = {
    [NOTICE]: () => {
      const N = C.notice;
      const person = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><circle cx="0" cy="-13" r="7"/><path d="M-12 13V8a12 10 0 0 1 24 0v5z"/></g>`;
      const people = (n) => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n > 1 ? 0 : 22} 0 76 40" aria-hidden="true">${n > 1 ? person(16, 24, 0.85) + person(60, 24, 0.85) : ""}${person(38, 25, 1.08)}</svg>`);
      const title = (t) => h("h3", {}, t);
      return h("section", { class: "notice" }, run(NOTICE), heading(N.title),
        h("p", { class: "intro" }, N.intro.map((l) => h("span", {}, l))),
        title("신청 대상"), h("p", { class: "target" }, N.target),
        h("div", { class: "how" }, N.how.map((w) => h("div", {}, people(w.people), h("p", { class: "who" }, w.who), h("p", { class: "kind" }, w.type),
          h("ul", {}, [...(w.people > 1 && crew ? [h("strong", {}, `대표자 포함 ${crew}`)] : []), ...w.points].map((t) => h("li", {}, t)))))),
        title("활동 내용"),
        h("ol", { class: "acts" }, N.activities.map(([a, b]) => h("li", {}, h("strong", {}, a), h("span", {}, b)))),
        h("p", { class: "until" }, h("span", {}, "모집 마감"), h("strong", {}, C.deadline ? day(new Date(C.deadline)) : "추후 안내")),
        h("div", { class: "foot" }, isClosed() ? h("p", { class: "note" }, "모집이 마감되었습니다. 관심을 가져 주셔서 감사합니다.")
          : button("신청하기", () => go(TYPE))));
    },

    [TYPE]: () => {
      const choice = (type, label) => button(label, () => { state.type = type; state.consent = false; go(FORM); });
      return h("section", { class: "type" }, run(TYPE), heading("어느 소속에서 신청하시나요?"),
        h("div", { class: "choices" }, choice("hq", "본사 · 개인 신청"), choice("branch", "지사 · 팀 신청")));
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
    return h("form", { novalidate: true, onsubmit: submitForm }, run(FORM),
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
    return h("form", { novalidate: true, onsubmit: submitForm,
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
    const code = field("code", "사내 신청 코드", state, "code", { maxlength: 60, placeholder: "사내 공지에 적힌 코드", autocapitalize: "off", spellcheck: "false" });
    const codeInput = code.querySelector("input"), codeError = (t) => { mark(codeInput, code.querySelector(".err"), t); codeInput.focus(); };
    const err = h("p", { class: "err", role: "alert" });
    const btn = button(hq ? "스터디그룹 신청하기" : "우리 팀 신청하기", async () => {
      if (!clean(state.code)) return codeError("사내 신청 코드를 입력해 주세요.");
      if (!state.consent) { err.textContent = "개인정보 수집·이용에 동의해 주세요."; return box.focus(); }
      const label = btn.firstChild, text = label.textContent;
      err.textContent = ""; btn.disabled = true; label.textContent = "신청서를 보내는 중…";
      try {
        await save();
        savedAt = new Date(); finished = true;
        go(DONE);
      } catch (e) {
        if (e.code === "WRONG_CODE") codeError(e.message); else err.textContent = e.message;
        btn.disabled = false; label.textContent = text;
      }
    });
    return h("section", {}, run(REVIEW), heading("이대로 신청할까요?"),
      h("dl", { class: "facts" }, rows.map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
      code,
      h("div", { class: "privacy" }, h("p", {}, h("b", {}, "개인정보 수집·이용 안내")),
        h("p", {}, `수집 항목: ${hq ? "이름, 부서" : "지사명, 팀명, 대표자와 팀원 이름"}, 신청 일시`),
        h("p", {}, `이용 목적: ${P.purpose}`),
        h("p", {}, `보유 기간: 신청일부터 ${P.retentionDays}일`),
        h("p", {}, `동의하지 않을 수 있으나, 이 경우 신청이 어렵습니다. 문의: ${P.contact}`)),
      h("label", { class: "consent", for: "consent" }, box, h("span", {}, hq ? "개인정보 수집·이용에 동의합니다. (필수)" : "팀원에게 위 내용을 알리고 동의를 받았으며, 개인정보 수집·이용에 동의합니다. (필수)")),
      err, h("div", { class: "foot" }, btn));
  }

  function done() {
    const lead = state.type === "hq" ? "함께 배우고 성장할 시간을 기대합니다." : "함께 읽고 나누는 특별한 여정을 응원합니다.";
    const lines = (x, dir) => [0, 1, 2, 3, 4].map((i) => `<path d="M${x} ${74 + i * 13}q${dir * 58} ${-15 + i} ${dir * 112} ${-5 + i * 0.6}"/>`).join("");
    const book = svg(`<svg xmlns="http://www.w3.org/2000/svg" class="book" viewBox="0 0 420 196" aria-hidden="true">
      <defs><linearGradient id="pl" x1="0" x2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset=".72" stop-color="#fbf5e8"/><stop offset="1" stop-color="#dfd9cd"/></linearGradient>
      <linearGradient id="pr" x1="0" x2="1"><stop offset="0" stop-color="#e3ddd1"/><stop offset=".2" stop-color="#fcf7ec"/><stop offset="1" stop-color="#fffdf7"/></linearGradient>
      <linearGradient id="rb" x1="0" x2="1"><stop offset="0" stop-color="#6fb2ea"/><stop offset=".5" stop-color="#8cc6f4"/><stop offset="1" stop-color="#62a6e0"/></linearGradient>
      <clipPath id="inbook"><path d="M206 47Q300 18 374 42L420 196H206Z"/></clipPath></defs>
      <ellipse cx="210" cy="172" rx="196" ry="15" fill="#c79d6d" opacity=".2"/>
      <path d="M14 163L44 45Q126 24 210 50Q294 24 376 45L406 163Q306 148 226 174H194Q114 148 14 163Z" fill="#5f97c9" stroke="#44759f" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M22 156L50 42Q130 22 210 50Q290 22 370 42L398 156Q296 140 210 168Q124 140 22 156Z" fill="#efe6d3" stroke="#c9b99b"/>
      <g fill="none" stroke="#d6c8ad" stroke-width="1"><path d="M24 152Q124 136 210 164Q296 136 396 152M26 148Q124 132 210 160Q296 132 394 148M28 144Q124 128 210 156Q296 128 392 144"/></g>
      <path d="M30 140L56 39Q134 18 210 48V152Q124 124 30 140Z" fill="url(#pl)" stroke="#d9cdb6"/><path d="M390 140L364 39Q286 18 210 48V152Q296 124 390 140Z" fill="url(#pr)" stroke="#d9cdb6"/>
      <g fill="none" stroke="#cbd8e6" stroke-width="1.3" stroke-linecap="round">${lines(194, -1)}${lines(262, 1)}</g>
      <g clip-path="url(#inbook)"><path class="ribbon" d="M222 40Q230 84 226 128L225 182L238 171L252 183Q254 128 248 84L244 32Z" fill="url(#rb)" stroke="#5597d2" stroke-width=".8"/></g></svg>`);
    return h("section", { class: "done" }, book, heading("신청이 완료되었습니다"), h("p", { class: "lead" }, lead),
      h("p", { class: "when" }, `${state.type === "hq" ? clean(state.hq.name) + " 님" : clean(state.branch.team) + " 팀"} · ${day(savedAt)} 접수`));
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
    WRONG_CODE: "신청 코드가 맞지 않습니다. 사내 공지에서 코드를 확인해 주세요.",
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
        body: JSON.stringify({ p_key: submission.key, ...data, p_code: state.code }),
      });
      out = await res.json();
    } catch {
      throw new Error("저장 여부를 확인하지 못했습니다. 연결을 확인하고 다시 눌러 주세요. 다시 눌러도 중복 접수되지 않습니다.");
    } finally { clearTimeout(timer); }
    if (res.ok && typeof out === "string" && out.length === 36) return;
    const m = MESSAGES[out && out.message];
    throw Object.assign(new Error((typeof m === "function" ? m() : m) || "신청이 저장되지 않았습니다. 잠시 후 다시 시도해 주세요."), { code: out && out.message });
  }
  function uuid() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const s = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    return s.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  }

  /* ── 화면 전환 ─────────────────────────────────────────── */
  /* 종이 한 장이 말리며 넘어가는 모양. t=0 덮인 상태, t=1 왼쪽으로 완전히 넘어간 상태.
     접히는 선이 오른쪽 아래에서 왼쪽으로 이동하고, 접힌 부분은 그 선에 비친 뒷면으로 그립니다. */
  const px = (n) => n.toFixed(1) + "px", poly = (...pts) => `polygon(${pts.map(([x, y]) => px(x) + " " + px(y)).join(",")})`;
  function bend({ top, rear, fold, cast }, W, H, t) {
    const e = t * t * (3 - 2 * t), b = W * (1 - e), k = 0.42 * (1 - e) + 1e-4, x0 = b + H * k;
    const nx = 1 / Math.hypot(1, k), ny = k * nx, x = Math.min(x0, W), y = x0 > W ? H - (W - b) / k : 0;
    const c = 2 * nx * nx - 1, s = 2 * nx * ny, L = H * 3;
    top.style.clipPath = poly([0, 0], [x, 0], [x, y], [b, H], [0, H]);
    rear.style.clipPath = poly([W - x, y], [0, y], [0, H], [W - b, H]);
    rear.style.transform = `matrix(${c},${s},${-s},${c},${-W * c + 2 * nx * nx * b + s * H},${-s * (W - b) + 2 * ny * ny * H})`;
    fold.style.transform = `translate(${px(W - b)},${px(H)}) rotate(${Math.atan2(ny, -nx)}rad) translateY(${px(-L / 2)})`;
    cast.style.transform = `translate(${px(b)},${px(H)}) rotate(${Math.atan2(ny, nx)}rad) translateY(${px(-L / 2)})`;
    fold.style.opacity = cast.style.opacity = Math.min(1, (W - b) / 60, b / 50);
    top.parentNode.style.visibility = t >= 1 ? "hidden" : "";
  }

  /* 첫 화면 그림과 빈 종이 두 장, 모두 세 장이 0.8초 동안 잇달아 넘어감 */
  async function flutter(swap) {
    const W = innerWidth, H = innerHeight, TOTAL = 800, GAP = 130, EACH = TOTAL - GAP * 2;
    const picture = hero.cloneNode(true);
    picture.removeAttribute("id"); picture.classList.add("leafed"); picture.style.position = "absolute";
    picture.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    const leaves = [picture, h("div", { class: "lines" }), h("div", { class: "lines" })].map((face) => {
      const p = { fold: h("div", { class: "strip" }), cast: h("div", { class: "strip" }), top: h("div", { class: "leafpage" }, face) };
      p.fold.style.height = p.cast.style.height = px(H * 3);
      p.rear = h("div", { class: "leafpage rear" }, p.fold);
      p.el = h("div", {}, h("div", { class: "under" }, p.cast), p.top, p.rear);
      return p;
    });
    const layer = h("div", { class: "flutter", "aria-hidden": "true" }, [...leaves].reverse().map((p) => p.el));
    layer.inert = true;
    const draw = (ms) => leaves.forEach((p, i) => bend(p, W, H, Math.min(1, Math.max(0, (ms - i * GAP) / EACH))));
    draw(0);
    document.body.append(layer);
    swap();
    await new Promise((end) => {
      let start;
      const step = (now) => {
        start ??= now;
        draw(now - start);
        now - start < TOTAL ? requestAnimationFrame(step) : end();
      };
      requestAnimationFrame(step);
      setTimeout(end, TOTAL + 1500); // 화면이 가려져 프레임이 멈춰도 다음으로 진행
    });
    layer.remove();
  }

  async function render(n) {
    const enter = () => {
      document.body.dataset.view = n === HERO ? "hero" : "page";
      hero.inert = n !== HERO; main.hidden = n === HERO;
      hero.classList.remove("near");
      page.replaceChildren(...(n === HERO ? [] : [pages[n]()]));
      scrollTo(0, 0);
    };
    if (current === HERO && n === NOTICE && !calm.matches) {
      hero.classList.add("near"); // 책 쪽으로 살짝 다가감
      await wait(380);
      await flutter(enter);
    } else {
      page.classList.add("swap");
      await wait(current === HERO ? 0 : 180);
      enter();
      page.classList.remove("swap");
    }
    current = n;
    (n === HERO ? $("heroTitle") : page.querySelector("h2")).focus({ preventScroll: true });
  }

  let queue = Promise.resolve();
  function show(n) {
    queue = queue.then(() => {
      if (n >= FORM && !state.type) n = TYPE;
      if (n === REVIEW && Object.keys(problems()).length) n = FORM;
      if (n === DONE && !finished) n = REVIEW;
      if (n !== current) return render(n);
    });
    return queue;
  }
  let moving = false;
  async function go(n) {
    if (moving) return;
    moving = true;
    history[n === DONE ? "replaceState" : "pushState"]({ s: n }, "");
    await show(n);
    moving = false;
  }
  addEventListener("popstate", (e) => {
    if (finished) { history.replaceState({ s: HERO }, ""); return location.reload(); }
    show(e.state ? e.state.s : HERO);
  });

  /* 종이 가장자리를 아주 조금 고르지 않게 */
  const edge = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * 100, (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * 2.4));
  document.documentElement.style.setProperty("--deckle", `polygon(${[
    ...edge(26, (p, j) => `${p}% ${j.toFixed(1)}px`), ...edge(26, (p, j) => `calc(100% - ${j.toFixed(1)}px) ${p}%`),
    ...edge(26, (p, j) => `${100 - p}% calc(100% - ${j.toFixed(1)}px)`), ...edge(26, (p, j) => `${j.toFixed(1)}px ${100 - p}%`)].join(",")})`);

  /* ── 시작 ──────────────────────────────────────────────── */
  document.title = C.cover.title;
  $("heroTitle").append(C.cover.title);
  $("open").append(C.cover.button);
  $("open").addEventListener("click", () => go(NOTICE));
  history.replaceState({ s: HERO }, "");
})();
