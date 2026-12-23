"use strict";
(() => {
  const C = window.STUDY_CONFIG, $ = (id) => document.getElementById(id);
  const API = C.supabase.url, KEY = C.supabase.publishableKey;
  let token = null, hq = [], teams = [], view = { hq: [], teams: [] };
  try { token = sessionStorage.getItem("study-admin"); } catch {}
  const remember = (t) => { token = t; try { t ? sessionStorage.setItem("study-admin", t) : sessionStorage.removeItem("study-admin"); } catch {} };

  class Expired extends Error {}
  async function call(path, opt = {}) {
    const res = await fetch(API + path, { ...opt, headers: { apikey: KEY, "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }), ...opt.headers } });
    if (res.status === 401 && token) throw new Expired("로그인이 만료되었습니다. 다시 로그인해 주세요.");
    const text = await res.text(), out = text ? JSON.parse(text) : null;
    if (!res.ok) throw Object.assign(new Error((out && (out.message || out.msg || out.error_description)) || "HTTP " + res.status), { status: res.status });
    return out;
  }
  async function all(path) { // 서버의 1회 최대 행 수와 관계없이 끝까지 조회
    const rows = [];
    for (;;) {
      const part = await call(`${path}&limit=500&offset=${rows.length}`);
      rows.push(...part);
      if (!part.length) return rows;
    }
  }

  const when = (s) => new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" }).format(new Date(s));
  const norm = (s) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();
  const el = (tag, text, attr = {}) => { const e = document.createElement(tag); e.textContent = text; for (const k in attr) e.setAttribute(k, attr[k]); return e; };

  function screen(loggedIn, msg = "") {
    $("login").hidden = loggedIn; $("panel").hidden = $("logout").hidden = !loggedIn;
    $("loginErr").textContent = msg;
  }
  function fail(e) {
    if (e instanceof Expired) { remember(null); screen(false, e.message); }
    else $("err").textContent = "불러오지 못했습니다. 새로고침을 눌러 주세요. (" + e.message + ")";
  }

  async function load() {
    $("err").textContent = "";
    if (!(await call("/rest/v1/rpc/studyclub_is_admin", { method: "POST", body: "{}" }))) {
      remember(null); return screen(false, "관리자로 등록되지 않은 계정입니다.");
    }
    const [h, t, s] = await Promise.all([
      all("/rest/v1/studyclub_hq_applications?select=id,name,department,created_at&order=created_at.desc,id"),
      all("/rest/v1/studyclub_branch_overview?select=*&order=created_at.desc,id"),
      call("/rest/v1/studyclub_settings?select=*"),
    ]);
    hq = h; teams = t;
    const keep = $("fBranch").value, names = [...new Set(teams.map((x) => x.branch_name))].sort((a, b) => a.localeCompare(b, "ko"));
    $("fBranch").replaceChildren(el("option", "모든 지사", { value: "" }), ...names.map((n) => el("option", n, { value: n })));
    $("fBranch").value = names.includes(keep) ? keep : "";
    summary(); draw(); checkSettings(s[0]); $("code").value = s[0].access_code;
    screen(true);
  }

  function summary() {
    const people = teams.reduce((n, t) => n + t.member_count, 0);
    $("sum").replaceChildren(...[["전체 신청 건수", hq.length + teams.length, "건"], ["본사 개인 신청", hq.length, "명"], ["지사 신청 팀", teams.length, "팀"],
      ["지사 신청 총인원", people, "명"], ["전체 신청 인원", hq.length + people, "명"]].map(([a, n, u]) => {
      const d = document.createElement("div"), dd = el("dd", n.toLocaleString("ko-KR"));
      dd.append(el("small", u)); d.append(el("dt", a), dd); return d;
    }));
  }

  function draw() {
    const type = $("fType").value, br = $("fBranch").value, q = norm($("q").value);
    view.hq = hq.filter((r) => !q || norm(r.name).includes(q));
    view.teams = teams.filter((r) => (!br || r.branch_name === br) && (!q || [r.team_name, r.leader_name, ...r.members].some((x) => norm(x).includes(q))));
    // 지사를 고르면 본사 목록은 해당이 없으므로 숨깁니다.
    $("hq").hidden = type === "branch" || (!type && !!br);
    $("branch").hidden = type === "hq";
    $("fBranch").disabled = type === "hq";
    $("hqN").textContent = view.hq.length + "명"; $("brN").textContent = view.teams.length + "팀";
    fill("hqRows", view.hq, hqCols); fill("brRows", view.teams, brCols);
    $("hqCsv").disabled = !view.hq.length; $("brCsv").disabled = !view.teams.length;
  }
  const hqCols = [["이름", (r) => r.name], ["부서", (r) => r.department], ["신청 일시", (r) => when(r.created_at)]];
  const brCols = [["지사명", (r) => r.branch_name], ["팀명", (r) => r.team_name], ["대표자", (r) => r.leader_name], ["팀원 수", (r) => r.member_count + "명"],
    ["팀원 명단", (r) => r.members.join(", ")], ["신청 일시", (r) => when(r.created_at)]];
  function fill(id, rows, cols) {
    $(id).replaceChildren(...(rows.length ? rows.map((r) => {
      const tr = document.createElement("tr");
      tr.append(...cols.map(([l, f]) => el("td", f(r), { "data-l": l }))); return tr;
    }) : [(() => { const tr = document.createElement("tr"); tr.append(el("td", "해당하는 신청이 없습니다.", { class: "none", colspan: cols.length })); return tr; })()]));
  }

  function csv(name, type, rows, cols) {
    const cell = (v) => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }; // 엑셀 수식 실행 방지
    const lines = [["신청 유형", ...cols.map((c) => c[0])], ...rows.map((r) => [type, ...cols.map((c) => c[1](r))])];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `${name}_${new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* config.js 의 접수 규칙과 서버 값 비교 */
  const wanted = () => ({ deadline: C.deadline ? new Date(C.deadline).toISOString() : null, team_min: C.team.min, team_max: C.team.max, retention_days: C.privacy.retentionDays });
  function checkSettings(s) {
    const w = wanted(), show = (v, u) => (v == null ? "제한 없음" : v + u), date = (v) => (v ? when(v) : "없음");
    const same = (s.deadline ? Date.parse(s.deadline) : null) === (w.deadline ? Date.parse(w.deadline) : null)
      && ["team_min", "team_max", "retention_days"].every((k) => s[k] === w[k]);
    $("sync").hidden = same;
    $("syncText").textContent = `설정 파일의 접수 규칙이 서버와 다릅니다. 반영할 값: 마감 ${date(w.deadline)}, 최소 ${show(w.team_min, "명")}, 최대 ${show(w.team_max, "명")}, 보유 ${show(w.retention_days, "일")}`;
    const old = s.retention_days ? [...hq, ...teams].filter((r) => Date.now() - Date.parse(r.created_at) > s.retention_days * 864e5).length : 0;
    $("expired").hidden = !old;
    $("expiredText").textContent = `보유기간 ${s.retention_days}일이 지난 신청이 ${old}건 있습니다.`;
    $("purgeBtn").textContent = `${old}건 삭제`; $("purgeBtn").dataset.ask = "";
  }

  const busy = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { fail(e); } finally { btn.disabled = false; } };
  $("syncBtn").onclick = busy($("syncBtn"), async () => {
    const r = await call("/rest/v1/studyclub_settings?id=eq.1", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(wanted()) });
    if (!r.length) throw new Error("권한 없음");
    checkSettings(r[0]);
  });
  $("codeForm").onsubmit = async (e) => {
    e.preventDefault();
    const code = $("code").value.trim(), n = norm(code).length, say = (t) => ($("codeMsg").textContent = t);
    if (n < 6 || n > 40) return say("코드는 공백을 빼고 6자 이상 40자 이하로 정해 주세요.");
    try {
      const r = await call("/rest/v1/studyclub_settings?id=eq.1", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ access_code: code }) });
      if (!r.length) throw new Error("권한 없음");
      say("저장했습니다. 지금부터 이 코드로만 신청됩니다.");
    } catch (x) { say(""); fail(x); }
  };
  $("purgeBtn").onclick = () => {
    const b = $("purgeBtn");
    if (!b.dataset.ask) { b.dataset.ask = "1"; b.textContent = "되돌릴 수 없습니다. 한 번 더 누르면 삭제"; return; }
    busy(b, async () => { await call("/rest/v1/rpc/studyclub_purge_expired", { method: "POST", body: "{}" }); await load(); })();
  };
  $("reload").onclick = busy($("reload"), load);
  ["fType", "fBranch"].forEach((id) => ($(id).onchange = draw)); $("q").oninput = draw;
  $("hqCsv").onclick = () => csv("본사_개인신청", "본사 개인", view.hq, hqCols);
  $("brCsv").onclick = () => csv("지사_팀신청", "지사 팀", view.teams, brCols);
  $("logout").onclick = async () => { try { await call("/auth/v1/logout", { method: "POST" }); } catch {} remember(null); location.reload(); };

  $("login").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    if (!API || !KEY) return screen(false, "config.js 에 Supabase 연결 정보가 아직 없습니다.");
    btn.disabled = true; $("loginErr").textContent = "";
    try {
      remember(null);
      const r = await call("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email: $("email").value, password: $("password").value }) });
      remember(r.access_token); $("password").value = "";
      await load();
    } catch (x) {
      remember(null);
      screen(false, x.status === 400 ? "이메일 또는 비밀번호가 맞지 않습니다." : "로그인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally { btn.disabled = false; }
  };
  if (token && API) load().catch((e) => { screen(true); fail(e); });
})();
