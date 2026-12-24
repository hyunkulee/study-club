-- 주의: 매년 다시 모집할 때는 실행하지 마세요. 표까지 모두 없어집니다.
-- 지난 신청만 비우는 방법은 README의 "매년 다시 모집하기"를 보세요.
-- 운영이 끝난 뒤 스터디그룹 전용 테이블을 모두 없앨 때만 실행합니다. 되돌릴 수 없습니다.
-- 먼저 관리자 화면에서 본사·지사 CSV를 내려받으세요. 다른 테이블은 건드리지 않습니다.
begin;
drop view public.studyclub_branch_overview;
drop function public.studyclub_submit_hq(uuid, text, text, boolean, text);
drop function public.studyclub_submit_branch(uuid, text, text, text, text[], boolean, text);
drop function public.studyclub_purge_expired();
drop function public.studyclub_check_open(text);
drop table public.studyclub_branch_members, public.studyclub_branch_teams,
           public.studyclub_hq_applications, public.studyclub_admins, public.studyclub_settings;
drop function public.studyclub_is_admin();
drop function public.studyclub_key(text);
drop function public.studyclub_clean(text);
commit;
