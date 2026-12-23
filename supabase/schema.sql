-- 스터디그룹 모집·신청: 전용 테이블 생성
-- 기존 테이블·데이터는 건드리지 않습니다. 이름은 모두 studyclub_ 로 시작합니다.
-- 같은 이름의 테이블이 이미 있으면 오류로 멈추고 아무것도 적용되지 않습니다.
begin;

-- ── 공통 함수 ────────────────────────────────────────────────
-- 표시용 정리(앞뒤·연속 공백), 비교용 정리(공백 제거·소문자)
create function public.studyclub_clean(t text) returns text
language sql immutable set search_path = ''
as $$ select btrim(regexp_replace(normalize(coalesce(t, ''), NFC), '\s+', ' ', 'g')) $$;

create function public.studyclub_key(t text) returns text
language sql immutable set search_path = ''
as $$ select lower(regexp_replace(normalize(coalesce(t, ''), NFC), '\s+', '', 'g')) $$;

-- ── 테이블 ───────────────────────────────────────────────────
-- 접수 규칙(1행). null = 제한 없음. 관리자 화면에서 config.js 값을 반영합니다.
create table public.studyclub_settings (
  id             smallint primary key default 1 check (id = 1),
  deadline       timestamptz,
  team_min       int check (team_min >= 1),
  team_max       int check (team_max >= 1),
  retention_days int check (retention_days >= 1),
  -- 사내 신청 코드. 관리자만 볼 수 있고, 공백과 대소문자는 구분하지 않습니다.
  access_code    text not null check (char_length(regexp_replace(access_code, '\s+', '', 'g')) between 6 and 40),
  check (team_min is null or team_max is null or team_min <= team_max)
);
insert into public.studyclub_settings (team_min, retention_days, access_code)
values (3, 30, upper(substr(md5(gen_random_uuid()::text), 1, 8)));  -- 임의 코드. 관리자 화면에서 바꿉니다.

-- 관리자 계정
create table public.studyclub_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- 본사: 1행 = 1명
create table public.studyclub_hq_applications (
  id               uuid primary key default gen_random_uuid(),
  application_type text not null default '본사 개인' check (application_type = '본사 개인'),
  name             text not null check (char_length(name) between 1 and 50),
  department       text not null check (char_length(department) between 1 and 80),
  submission_key   uuid not null unique,
  consented_at     timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create unique index studyclub_hq_no_duplicate
  on public.studyclub_hq_applications (public.studyclub_key(name), public.studyclub_key(department));

-- 지사: 1행 = 1팀
create table public.studyclub_branch_teams (
  id               uuid primary key default gen_random_uuid(),
  application_type text not null default '지사 팀' check (application_type = '지사 팀'),
  branch_name      text not null check (char_length(branch_name) between 1 and 80),
  team_name        text not null check (char_length(team_name) between 1 and 80),
  leader_name      text not null check (char_length(leader_name) between 1 and 50),
  submission_key   uuid not null unique,
  consented_at     timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create unique index studyclub_branch_no_duplicate
  on public.studyclub_branch_teams (public.studyclub_key(branch_name), public.studyclub_key(team_name));

-- 지사 팀원: 1행 = 1명 (대표자 포함)
create table public.studyclub_branch_members (
  team_id   uuid not null references public.studyclub_branch_teams (id) on delete cascade,
  position  int  not null check (position >= 1),
  name      text not null check (char_length(name) between 1 and 50),
  is_leader boolean not null default false,
  primary key (team_id, position)
);
create unique index studyclub_member_no_duplicate
  on public.studyclub_branch_members (team_id, public.studyclub_key(name));
create unique index studyclub_one_leader
  on public.studyclub_branch_members (team_id) where is_leader;

-- ── 관리자 판별 ──────────────────────────────────────────────
create function public.studyclub_is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.studyclub_admins where user_id = auth.uid()) $$;

-- ── 신청 저장 ────────────────────────────────────────────────
-- 방문자는 테이블에 직접 접근할 수 없고 아래 두 함수로만 신청합니다.
create function public.studyclub_check_open(p_code text) returns public.studyclub_settings
language plpgsql stable set search_path = ''
as $$
declare s public.studyclub_settings;
begin
  select * into strict s from public.studyclub_settings where id = 1;
  if s.deadline is not null and now() > s.deadline then
    raise exception 'DEADLINE_PASSED';
  end if;
  if public.studyclub_key(p_code) <> public.studyclub_key(s.access_code) then
    raise exception 'WRONG_CODE';
  end if;
  return s;
end $$;

create function public.studyclub_submit_hq(
  p_key uuid, p_name text, p_department text, p_consent boolean, p_code text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id   uuid;
  v_name text := public.studyclub_clean(p_name);
  v_dept text := public.studyclub_clean(p_department);
begin
  -- 같은 신청을 다시 보낸 경우(응답 유실 등) 새로 저장하지 않고 성공으로 답합니다.
  select id into v_id from public.studyclub_hq_applications
   where submission_key = p_key and name = v_name and department = v_dept;
  if found then return v_id; end if;

  perform public.studyclub_check_open(p_code);
  if p_key is null or v_name = '' or v_dept = ''
     or char_length(v_name) > 50 or char_length(v_dept) > 80 then
    raise exception 'INVALID_INPUT';
  end if;
  if p_consent is not true then raise exception 'CONSENT_REQUIRED'; end if;

  insert into public.studyclub_hq_applications (name, department, submission_key)
  values (v_name, v_dept, p_key) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'DUPLICATE_APPLICATION';
end $$;

-- 팀과 팀원 전체가 한 트랜잭션입니다. 한 명이라도 실패하면 팀까지 모두 취소됩니다.
create function public.studyclub_submit_branch(
  p_key uuid, p_branch text, p_team text, p_leader text, p_members text[], p_consent boolean, p_code text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  s        public.studyclub_settings;
  v_id     uuid;
  v_branch text := public.studyclub_clean(p_branch);
  v_team   text := public.studyclub_clean(p_team);
  v_leader text := public.studyclub_clean(p_leader);
  v_all    text[];
  v_count  int;
begin
  select id into v_id from public.studyclub_branch_teams
   where submission_key = p_key and branch_name = v_branch
     and team_name = v_team and leader_name = v_leader;
  if found then return v_id; end if;

  s := public.studyclub_check_open(p_code);
  -- 비정상적으로 큰 요청만 차단(인원 기준 아님)
  if pg_column_size(p_members) > 100000 then raise exception 'INVALID_INPUT'; end if;
  if p_key is null or v_branch = '' or v_team = '' or v_leader = ''
     or char_length(v_branch) > 80 or char_length(v_team) > 80 then
    raise exception 'INVALID_INPUT';
  end if;
  if p_consent is not true then raise exception 'CONSENT_REQUIRED'; end if;

  -- 대표자를 1번으로 넣고, 명단에 다시 적힌 대표자는 제외합니다.
  select array[v_leader] || coalesce(array_agg(n order by o), '{}') into v_all
    from (select public.studyclub_clean(m) as n, o
            from unnest(p_members) with ordinality as t(m, o)) x
   where n <> '' and public.studyclub_key(n) <> public.studyclub_key(v_leader);

  v_count := cardinality(v_all);
  if exists (select 1 from unnest(v_all) n where char_length(n) > 50) then
    raise exception 'INVALID_INPUT';
  end if;
  if (select count(distinct public.studyclub_key(n)) from unnest(v_all) n) <> v_count then
    raise exception 'DUPLICATE_MEMBER';
  end if;
  if v_count < s.team_min then raise exception 'TEAM_TOO_SMALL'; end if;
  if v_count > s.team_max then raise exception 'TEAM_TOO_LARGE'; end if;

  insert into public.studyclub_branch_teams (branch_name, team_name, leader_name, submission_key)
  values (v_branch, v_team, v_leader, p_key) returning id into v_id;

  insert into public.studyclub_branch_members (team_id, position, name, is_leader)
  select v_id, o, n, o = 1 from unnest(v_all) with ordinality as t(n, o);
  return v_id;
exception when unique_violation then
  raise exception 'DUPLICATE_APPLICATION';
end $$;

-- ── 관리자용 ─────────────────────────────────────────────────
create view public.studyclub_branch_overview with (security_invoker = on) as
select t.id, t.application_type, t.branch_name, t.team_name, t.leader_name,
       (select count(*) from public.studyclub_branch_members m where m.team_id = t.id)::int as member_count,
       array(select m.name from public.studyclub_branch_members m
              where m.team_id = t.id order by m.position) as members,
       t.created_at
  from public.studyclub_branch_teams t;

-- 보유기간이 지난 신청 삭제. 관리자가 화면에서 직접 실행할 때만 동작합니다.
create function public.studyclub_purge_expired() returns int
language plpgsql security definer set search_path = ''
as $$
declare d int; a int; b int;
begin
  if not public.studyclub_is_admin() then raise exception 'NOT_ADMIN'; end if;
  select retention_days into d from public.studyclub_settings where id = 1;
  if d is null then return 0; end if;
  delete from public.studyclub_hq_applications where created_at < now() - make_interval(days => d);
  get diagnostics a = row_count;
  delete from public.studyclub_branch_teams where created_at < now() - make_interval(days => d);
  get diagnostics b = row_count;
  return a + b;
end $$;

-- ── 접근 권한(RLS) ───────────────────────────────────────────
alter table public.studyclub_settings        enable row level security;
alter table public.studyclub_admins          enable row level security;
alter table public.studyclub_hq_applications enable row level security;
alter table public.studyclub_branch_teams    enable row level security;
alter table public.studyclub_branch_members  enable row level security;

revoke all on public.studyclub_settings, public.studyclub_admins, public.studyclub_hq_applications,
              public.studyclub_branch_teams, public.studyclub_branch_members,
              public.studyclub_branch_overview
  from public, anon, authenticated;

grant select on public.studyclub_settings, public.studyclub_hq_applications,
                public.studyclub_branch_teams, public.studyclub_branch_members,
                public.studyclub_branch_overview to authenticated;
grant update (deadline, team_min, team_max, retention_days, access_code) on public.studyclub_settings to authenticated;

create policy studyclub_admin_read on public.studyclub_settings
  for select to authenticated using ((select public.studyclub_is_admin()));
create policy studyclub_admin_update on public.studyclub_settings
  for update to authenticated using ((select public.studyclub_is_admin()))
  with check ((select public.studyclub_is_admin()));
create policy studyclub_admin_read on public.studyclub_hq_applications
  for select to authenticated using ((select public.studyclub_is_admin()));
create policy studyclub_admin_read on public.studyclub_branch_teams
  for select to authenticated using ((select public.studyclub_is_admin()));
create policy studyclub_admin_read on public.studyclub_branch_members
  for select to authenticated using ((select public.studyclub_is_admin()));

revoke all on function
  public.studyclub_clean(text), public.studyclub_key(text), public.studyclub_is_admin(),
  public.studyclub_check_open(text), public.studyclub_purge_expired(),
  public.studyclub_submit_hq(uuid, text, text, boolean, text),
  public.studyclub_submit_branch(uuid, text, text, text, text[], boolean, text)
  from public, anon, authenticated;
grant execute on function
  public.studyclub_submit_hq(uuid, text, text, boolean, text),
  public.studyclub_submit_branch(uuid, text, text, text, text[], boolean, text)
  to anon, authenticated;
grant execute on function public.studyclub_is_admin(), public.studyclub_purge_expired() to authenticated;

commit;
