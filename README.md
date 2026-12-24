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

## 매년 다시 모집하기
주소와 QR은 해마다 그대로 씁니다. 마감일이 지나면 신청이 자동으로 막히고, 아래 순서를 마치면 다시 열립니다.

1. **지난 신청 정리**: 관리자 화면에서 본사·지사 CSV를 내려받은 뒤, 보유기간이 지난 신청의 삭제 버튼을 누릅니다. 지난 신청이 남아 있으면 같은 이름과 부서(지사는 지사명과 팀명)로 다시 신청할 수 없습니다.
2. **신청 코드 교체**: 관리자 화면에서 새 코드를 저장합니다.
3. **내용 수정**: `config.js`에서 마감일(`deadline`)을 새 연도로 바꾸고, 필요하면 문구와 팀 인원도 고칩니다. 제목은 `index.html`의 `<title>`과 `og:title`에도 있습니다.
4. **디자인 교체(필요할 때만)**: 첫 화면 그림은 `assets/reading-room.webp`와 `.png`, 색과 글꼴은 `style.css`입니다. 창밖의 새는 지금 그림의 창문 위치에 맞춰져 있으니, 그림을 바꾸면 `style.css`의 `.pane`도 함께 맞춥니다.
5. **접수 열기**: 몇 분 뒤 관리자 화면을 새로고침하고 **서버에 반영**을 누릅니다. 누르기 전에는 신청이 저장되지 않습니다.
6. **점검 후 배포**: 휴대폰으로 한 건 신청해 관리자 화면에 보이는지 확인합니다. 점검한 신청은 Supabase Table Editor의 `studyclub_hq_applications` 또는 `studyclub_branch_teams`에서 그 행만 지웁니다.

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

## 완전히 그만둘 때
해마다 다시 쓸 때는 실행하지 마세요. CSV를 내려받은 뒤 `supabase/drop.sql`을 실행하면 스터디그룹 전용 테이블과 함수만 삭제됩니다.
