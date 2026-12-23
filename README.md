# 스터디그룹 모집·신청 페이지

HTML·CSS·JavaScript만 사용합니다. 빌드 과정과 외부 라이브러리가 없습니다.

| 파일 | 역할 |
|---|---|
| `config.js` | 문구, 마감일, 팀 인원, 개인정보 보유기간, Supabase 공개 키 |
| `index.html` `style.css` `app.js` | 신청 페이지 |
| `admin.html` `admin.css` `admin.js` | 관리자 화면 |
| `supabase/schema.sql` | 전용 테이블, 저장 함수, 접근 권한(RLS) |

## 내용 바꾸기
`config.js`만 수정합니다. 마감일·팀 인원·보유기간은 서버도 검사하므로, 수정한 뒤 관리자 화면에 로그인해 **서버에 반영**을 누르세요.

## 신청 코드
코드가 맞아야만 신청이 저장됩니다. 코드는 서버에만 있고, 관리자 화면에서 확인하고 바꿀 수 있습니다. 이 저장소의 파일에는 적지 마세요.

## 처음 설치
1. Supabase SQL Editor에서 `supabase/schema.sql`을 한 번 실행합니다.
2. Authentication → Users → Add user 로 관리자 계정을 만듭니다.
3. SQL Editor에서 그 계정을 관리자로 등록합니다.
   `insert into public.studyclub_admins select id from auth.users where email = '관리자 이메일';`
4. `config.js`의 `supabase`에 Project URL과 publishable 키를 넣습니다. secret·service_role 키는 넣지 마세요.
5. GitHub 저장소 Settings → Pages에서 `main` 브랜치의 루트를 게시합니다.

## 관리자 화면
`…/admin.html`에서 로그인하면 요약, 본사·지사 목록, 필터, 검색, CSV를 쓸 수 있습니다. CSV에는 현재 화면에 걸러진 목록이 담깁니다.

## 개인정보
방문자는 테이블을 읽거나 직접 쓸 수 없고, 저장 함수로 신청만 할 수 있습니다. 보유기간이 지난 신청이 있으면 관리자 화면에 삭제 버튼이 나타납니다. 자동으로 삭제되지는 않습니다.

## 운영 종료 후 정리
CSV를 내려받은 뒤 `supabase/drop.sql`을 실행하면 스터디그룹 전용 테이블과 함수만 삭제됩니다.
