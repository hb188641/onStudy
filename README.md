# 온스터디

교재 본문을 넣으면 공부 가이드와 퀴즈를 만들어 주는 Flask + SQLite 학습 앱입니다.
React + TypeScript 프런트(`frontend/`) + Flask API(`app.py`) + SQLite(`data.db`) 구성으로,
개인·가족 단위의 소규모 운영을 전제로 합니다.

> AI가 만드는 인용문은 원문과 대조해 주지만, 정답·해설의 의미적 정확도를 보장하지 않습니다.
> 중요한 시험 직전에는 반드시 교재 원문으로 재확인하세요.
> AI 작업에는 입력한 본문이 외부 AI 제공자에게 전송됩니다. 개인정보는 입력하지 마세요.

## 목차

- [주요 기능](#주요-기능)
- [화면 흐름](#화면-흐름)
- [빠른 시작](#빠른-시작)
- [환경 설정](#환경-설정)
- [사용법](#사용법)
- [AI 작업과 한도](#ai-작업과-한도)
- [데이터와 학습](#데이터와-학습)
- [API 개요](#api-개요)
- [프로젝트 구조](#프로젝트-구조)
- [개발과 테스트](#개발과-테스트)
- [직접 운영하기](#직접-운영하기)
- [백업과 복구](#백업과-복구)
- [보안](#보안)
- [제한과 주의](#제한과-주의)
- [자주 묻는 질문](#자주-묻는-질문)
- [라이선스](#라이선스)

## 주요 기능

| 영역 | 내용 |
|---|---|
| 단원 관리 | 과목·제목·본문(최대 300,000자) 저장. 계정당 최대 500개. 검색·과목 필터·선택 일괄 작업 |
| 책 사진 OCR | 단원 편집에서 이미지 최대 20장 선택. 브라우저에서 압축 후 AI 판독, 페이지 순서대로 본문에 추가. `jpg/png/webp/gif`만 허용 |
| 공부 가이드 | 본문 기반 한줄 요약·핵심 주제·용어·순서·예시·연결·헷갈리기 쉬운 점. 목차 내비게이션 제공 |
| 퀴즈 5유형 | 객관식(mcq)·O/X(ox)·순서 배열(sequence)·짝 연결(matching)·단답형(short). 프리셋 5/10/15문제, 서버 채점 |
| 오답·복습 | 틀린 문제 다시 풀기(선택지 순서 변경), 약점 집중 출제, 주제별 최근 20문제 기준 복습 분석 |
| 문제 품질 관리 | 의심 문항은 답안 해설의 ‘복습 통계에서 제외’로 통계·재출제에서 제외 |
| 테마·외관 | 밝게/어둡게/자동, 투명 효과 켜기/끄기, 모바일 하단 탭, PWA 설치 지원 |
| 기록 내보내기 | 내 단원·퀴즈·문제·풀이를 JSON으로 다운로드 |
| 관리 | 관리자용 사용자별 단원·퀴즈 수, AI 호출·토큰 집계(일/종류/사용자별) |

퀴즈 유형 라벨은 서버와 화면이 동일합니다(`app.py:116-128`):
`mcq=객관식`, `ox=O/X`, `sequence=순서 배열`, `matching=짝 연결`, `short=단답형`.

## 화면 흐름

모든 화면은 React 앱의 해시 라우터로 동작합니다.
단원/복습/관리 탭은 각자의 마지막 경로와 입력·풀이 상태를 독립 유지합니다(새로고침 후 복원 아님).

- `#/` 학습 홈: 이어서 풀 퀴즈, 저장 단원·준비 가이드·미완료 수 요약, 단원 검색 + 과목 필터, 단원 카드 목록, 최근 퀴즈, 실행 중 작업 표시
- `#/edit/<id>` 단원 편집: 제목·과목·본문 입력, 글자 수 진행률, 책 사진 OCR, 저장·삭제. 초안은 탭별 임시 저장(`onstudy-draft:<사용자>:<단원>`)
- `#/unit/<id>` 가이드: 읽기 본문 + 목차 + `이 단원으로 퀴즈 풀기` 이동. 가이드 재생성 가능
- `#/setup` 퀴즈 설정: 단원 선택, 모드(일반/약점/오답), 유형별 개수(0~15), 프리셋 `5문제 {2,1,0,1,1}` / `10문제 {4,2,1,1,2}` / `15문제 {6,3,2,2,2}`
- `#/quiz/<id>` 풀이: 진행률, 객관식·O/X·순서·짝연결·단답 입력, 채점 후 내 답·정답·해설·근거 표시, KaTeX 수식 렌더링
- `#/stats` 복습 분석: 점수 링, 주제별 미터, 틀린 문제 목록, 오답 재풀기·약점 집중 버튼
- `#/admin` 관리: 사용자별 단원·퀴즈 수, AI 호출·토큰 집계
- 계정 메뉴: 화면 모드, 투명 효과, 비밀번호 변경, 내 기록 내려받기, 로그아웃

## 빠른 시작

필요 조건: Python 3.12 이상.

```sh
python3 -m venv venv
venv/bin/pip install -r requirements.lock
cp .env.example .env
# .env에 OPENAI_API_KEY와 APP_USERS를 반드시 설정
venv/bin/python app.py
```

브라우저에서 http://127.0.0.1:5000 을 엽니다.

- `requirements.txt`: `Flask==3.1.3`, `openai==3.16.2`, `python-dotenv==1.2.3`, `gunicorn==26.2.0`
- 개발 의존성(`requirements-dev.txt`): 위 파일 + `pytest==9.1.1`
- `.env`, `.secret_key`, `data.db`는 환경별로 유지하고 권한 600으로 보관합니다.

최소 `.env` 예시:

```sh
OPENAI_API_KEY=sk-...
APP_USERS=me:10자이상비밀번호,spouse:10자이상비밀번호
```

## 환경 설정

`.env.example` 전체 목록과 코드 기본값(`app.py:41-79`) 기준입니다.

| 변수 | 필수 | 기본값 | 설명 |
|---|---|---|---|
| `OPENAI_API_KEY` | 예 | 없음 | 없으면 AI 호출 시 500. 유료 키이므로 서버에만 보관 |
| `APP_USERS` | 예 | 없음 | `아이디:비밀번호` 쉼표 나열. 아이디 `^[가-힣a-zA-Z0-9_-]{2,20}$`, 공백 없음. 모두 관리자. 비어있으면 시작 실패 |
| `OPENAI_MODEL` | 아니오 | `gpt-5.6-luna` | 가이드·퀴즈·채점 기본 모델 |
| `OCR_MODEL` | 아니오 | `OPENAI_MODEL`과 동일 | 비우면 기본 모델로 책 사진 판독 |
| `OPENAI_REASONING_EFFORT` | 아니오 | `low` | `low/medium/high`. 비우면 파라미터 미전송 |
| `DAILY_AI_CALL_LIMIT` | 아니오 | `300` | 하루 전체 AI 호출 상한 |
| `USER_DAILY_AI_CALL_LIMIT` | 아니오 | `50` | 일반 사용자 1인당 하루 상한. 관리자는 제외 |
| `SIGNUP_ENABLED` | 아니오 | `0` | `1`이면 공개 가입 허용 |
| `SIGNUP_CODE` | 아니오 | 없음 | 설정하면 초대코드 일치 시에만 가입 허용. 설정 자체가 가입을 켬 |
| `HOST` / `PORT` | 아니오 | `127.0.0.1` / `5000` | 로컬은 그대로, 운영은 systemd·Nginx 뒤에서 사용 |
| `COOKIE_SECURE` | 아니오 | `0` | HTTPS 프록시 뒤 운영에서만 `1` |
| `TRUST_PROXY` | 아니오 | `0` | 프록시 뒤 운영에서만 `1` |
| `DB_PATH` | 아니오 | `app.py` 옆 `data.db` | SQLite 파일 위치. WAL 모드, 타임아웃 15초 |
| `SECRET_KEY` | 아니오 | `.secret_key` 자동 생성 | 없으면 600 권한으로 자동 생성. 바꾸면 전 세션 무효 |
| `APP_TIMEZONE` | 아니오 | `Asia/Seoul` | 날짜·일일 한도 초기화 기준 |
| `LEGACY_OWNER` | 아니오 | `admin` 또는 첫 `APP_USERS` | 소유자 없는 기존 공유 기록 귀속 계정 |
| `MAX_AI_INPUT_BYTES` | 아니오 | `120000` | AI 입력 UTF-8 바이트 상한 |
| `MAX_OUTPUT_TOKENS` | 아니오 | `6000` | 일반 작업 출력 토큰 상한 |
| `OCR_MAX_OUTPUT_TOKENS` | 아니오 | `16000` | OCR 출력 토큰 상한 |
| `MAX_UPLOAD_BYTES` | 아니오 | `83886080` (80MB) | 이미지 합계 상한. Flask `MAX_CONTENT_LENGTH`와 동일 |
| `OCR_MAX_IMAGES` | 아니오 | `20` | 한 번에 올리는 책 사진 상한 |
| `DAILY_TOKEN_LIMIT` | 아니오 | `2000000` | 하루 전체 토큰 예산(결제 한도가 아닌 앱 내부 예산) |
| `USER_DAILY_TOKEN_LIMIT` | 아니오 | `300000` | 사용자 1인당 하루 토큰 예산 |

계정 규칙:

- 아이디: 2~20자, 한글·영문·숫자·`_`·`-`만 가능
- 비밀번호: 신규·변경 모두 10~128자
- `APP_USERS`는 관리자, 일반 가입으로 만든 계정은 일반 사용자(관리 기능 없음)
- 관리자 비밀번호를 `.env`에서 바꾸면 기존 로그인 세션은 다음 요청에서 무효화됩니다
- 일반 가입은 기본 차단(403). `SIGNUP_CODE` 설정 시 코드 일치 가입 허용, `SIGNUP_ENABLED=1` 시 공개 가입 허용

## 사용법

### 단원 만들기

1. 홈에서 `새 단원` → 제목·과목·본문 입력 → 저장
2. 과목은 `국어/영어/수학/사회/과학/역사` 선택, `기타` 선택 시 자유 입력(최대 30자)
3. 본문은 최대 300,000자. 1,000자 미만이면 짧다는 안내가 표시됩니다
4. 본문·과목 수정 시 `revision`이 증가하고 가이드가 초기화됩니다. 이전 문제·정답은 보존되지만 신규 채점과 복습 반영은 중단됩니다

### 책 사진으로 본문 입력

1. 편집 화면에서 책 사진 최대 20장 선택
2. `jpg/png/webp/gif`만 허용, 브라우저가 자동 압축
3. 썸네일에서 `←/→` 순서 변경·`×` 삭제 가능
4. `사진을 본문으로 변환` → `{text, pages}`가 페이지 순서대로 본문 끝에 추가
5. 저장 전 판독 결과를 반드시 확인·수정하세요

### 가이드 보기

- `POST /api/units/<id>/guide`는 비동기 작업으로 실행됩니다(아래 AI 작업 참조)
- 화면이 202와 `job_id`를 받아 1.5초 간격으로 `GET /api/jobs/<id>`를 조회합니다
- 새로고침 후에는 단원 목록의 작업 확인 버튼에서 이어 확인할 수 있습니다
- 입력 본문 보기는 `<details>`로 접혀 있으며, AI 생성물과 구분됩니다

### 퀴즈 풀기

- 설정에서 모드 선택: 일반 퀴즈(`initial`)/약점 집중(`weak`)/오답 다시 풀기(`retry`)
- 유형별 개수는 각 0~15. 요청보다 적게 생성되면 `missing:{유형:부족수}`와 함께 `그대로 풀기/설정 변경`을 묻습니다
- 풀이 중 정답은 숨겨지며, 답안 제출 후에만 내 답·정답·해설·근거가 표시됩니다
- 단답형은 정규화 후 일치하면 즉시 정답, 애매하면 AI 채점
- 같은 문제를 두 번 제출하면 최초 답안을 그대로 반환합니다(중복 채점·과금 방지)
- 문제 오류가 의심되면 `문제 신고`(= 복습 통계에서 제외)를 사용하세요. 통계·재출제에서 빠집니다

### 복습 분석

- `GET /api/stats` 기준: 단원별 맞힌 수, 주제별 미터, 최근 틀린 문제 최대 60개
- 주제별 미터는 현재 본문 기준 최근 서로 다른 문제 20개를 사용합니다
- 3문제 미만은 표본 부족, 정답률 60% 미만은 복습 권장. 숙련도 측정치가 아닌 참고 지표입니다
- 오답 재풀기는 선택지 순서를 바꿔 출제합니다

### 테마·투명 효과·모바일

- 화면 모드: `자동/밝게/어둡게`, `localStorage onstudy-theme`에 저장
- 투명 효과: `켜짐/꺼짐`, `localStorage onstudy-glass`에 저장. OS의 `투명도 줄이기/대비 높이기/강제 색상`에서는 자동 불투명 처리
- 모바일 하단 탭은 `단원/복습` 2개. 작업 바(`#context-dock`) 표시 중이거나 키보드 입력 중에는 숨겨 겹침을 방지합니다
- PWA: `manifest.webmanifest`(`standalone`, 아이콘 192/512/maskable), `favicon-32.png`, `apple-touch-icon.png` 제공

## AI 작업과 한도

가이드·퀴즈·보충 요약 POST는 `Idempotency-Key`가 필요합니다.

- 형식: `[A-Za-z0-9_-]{16,100}`. 화면이 `crypto.randomUUID()`로 자동 생성·재사용합니다
- 서버는 즉시 `202 {job_id}` 반환, `GET /api/jobs/<id>`로 `{status, result, http_status}` 조회
- 같은 사용자·같은 키·같은 내용 → 같은 `job_id` 반환
- 같은 키·다른 내용 → 409. 다른 키는 새 작업
- 전역 실행 작업 2개 초과 또는 내 실행 작업 1개 초과 → 429

동시성·시간·예산:

- 운영 프로세스는 반드시 1개. Gunicorn `workers 1 / threads 8`을 유지하세요. 2개 이상이면 예산·작업 큐가 깨집니다
- 작업 결과는 SQLite에 저장되지만, 재시작 시 실행 중 작업은 실패로 종료합니다
- 외부 AI 재시도는 꺼져 있음(`max_retries=0`). 호출당 최대 90초, 작업당 10분 예산 검사
- 같은 문제 동시 채점은 1건만 수행하고 나머지는 409(`이미 채점 중`)
- 일일 호출·토큰은 DB 트랜잭션으로 호출 전 예약 → 성공 시 실제 토큰 정산, 실패 시 예약 유지
- `DAILY_AI_CALL_LIMIT 300` / `USER_DAILY_AI_CALL_LIMIT 50` / `DAILY_TOKEN_LIMIT 2,000,000` / `USER_DAILY_TOKEN_LIMIT 300,000`
- 날짜·한도는 `APP_TIMEZONE`(기본 `Asia/Seoul`) 기준

## 데이터와 학습

- 단원·퀴즈·문제·풀이·내보내기는 계정별로 완전히 분리됩니다. 남의 `unit_id/quiz_id` 접근은 404로 숨깁니다
- 소유자 없는 기존 기록은 `LEGACY_OWNER`에 귀속됩니다. 원본 DB 백업을 반드시 보존하세요
- 본문·과목 변경은 `revision+1`. 새 문제는 변경 후 본문으로만 만들고,이전 문제는 신규 채점·통계에서 제외됩니다
- 중복 답안은 최초 1행만 유지(`UNIQUE(question_id)` + `INSERT OR IGNORE`). 기존 중복은 `attempts_archive`에 보존됩니다
- 본문 편집 초안은 브라우저 탭별 임시 저장이며 로그아웃 시 지워집니다
- 사용자 JSON 내보내기는 개인 열람용이며 서버 전체 복구 형식이 아닙니다

## API 개요

인증: `APP_USERS`는 항상 관리자, DB 가입자는 일반 사용자. `GET /api/me`만 공개 상태 조회, 나머지는 로그인 필요.

| 메서드 | 경로 | 설명 |
|---|---|---|
| `POST` | `/api/login` | 로그인. IP·계정별 제한, 5회 실패 후 429 가능 |
| `POST` | `/api/signup` | 회원가입. 기본 403, 초대·공개 설정 시만 허용 |
| `POST` | `/api/logout` | 로그아웃(세션 파기) |
| `POST` | `/api/password` | DB 계정 비밀번호 변경 후 재로그인 |
| `GET` | `/api/me` | 로그인 상태·관리자 여부·모델·가입 개방 여부 |
| `GET/POST` | `/api/units` | 내 단원 목록(단원별 맞힌 수 포함)/새 단원(계정당 500개 상한) |
| `POST` | `/api/ocr` | 책 사진 동기 판독. 최대 20장·80MB |
| `GET/PUT/DELETE` | `/api/units/<id>` | 단원 조회/수정(본문·과목 변경 시 revision 증가)/삭제 |
| `POST` | `/api/units/<id>/guide` | 가이드 비동기 생성. 202 + `job_id` |
| `GET` | `/api/stats` | 단원별 현황·주제별 분석·최근 오답 최대 60개 |
| `POST` | `/api/quiz` | 퀴즈 비동기 생성(`initial/weak/retry`). 202 + `job_id` |
| `GET` | `/api/quizzes` | 내 최근 퀴즈 12개(푼 수·맞힌 수 포함) |
| `GET/DELETE` | `/api/quiz/<id>` | 퀴즈 조회(미풀이 정답 숨김)/삭제 |
| `POST` | `/api/answer` | 채점. 중복 제출은 최초 답안 반환,기존 revision은 409 |
| `POST` | `/api/questions/<id>/exclude` | 문항을 복습 통계·재출제에서 제외 |
| `POST` | `/api/mini-guide` | 약점 보충 요약 비동기 생성 |
| `GET` | `/api/jobs/<id>`, `/api/jobs` | 작업 결과 조회 / 내 실행 중 작업 목록 |
| `GET` | `/api/health` | 공개 헬스체크. DB `SELECT 1` 포함 `{ok:true}` |
| `GET` | `/api/admin/users` | 관리자 전용. 환경·DB 계정별 AI·단원·퀴즈 집계 |
| `GET` | `/api/admin/usage` | 관리자 전용. `?days=1..90(기본 14)` 일·종류·사용자별 집계 |
| `GET` | `/api/export` | 내 기록 JSON 다운로드(`onstudy-YYYY-MM-DD.json`) |
| `GET` | `/`, `/react/<path>`, `/assets/<path>`, `/manifest.webmanifest` | 화면(배포용 React 빌드)·정적 에셋(에셋 86400초 캐시)·PWA 매니페스트 |

공통 보안: `/api`는 `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`(`app.py:166-173`). GET 제외 요청은 `Origin` 검사.

## 프로젝트 구조

```text
app.py                  Flask API + SQLite 스키마·마이그레이션. `/`는 static/react 제공
frontend/               React + TypeScript 소스, Vite 빌드·Vitest 테스트
static/react/           배포용 React 빌드 결과(`npm run build`로 재생성)
static/index.html       구 단일 파일 SPA 보관본. 서빙하지 않음(롤백용 보관)
static/manifest.webmanifest  PWA 매니페스트
static/assets/brand/    워드마크·심볼·아이콘(favicon/192/512/maskable)
static/assets/illustrations/  빈 화면·로그인·OCR·퀴즈 삽화(png + web/webp)
static/assets/liquid-glass.css|js  유리 재질·굴절 어댑터
static/assets/vendor/avenra-liquid-glass/  광학 코어(MIT, 로컬 벤더)
static/assets/glass-preview.*  재질 미리보기(개발 참고용)
deploy/history-study.service  운영 systemd 템플릿
deploy/history-study-backup.{service,timer}  일일 백업
deploy/backup.py        SQLite backup API 스냅샷 + 검증
deploy/release.sh       스테이징→운영 반영·롤백 스크립트
deploy/Caddyfile.example  Caddy 참고 예시(현 운영은 Nginx)
tests/test_app.py       회귀 테스트 31건
tests/glass-browser.cjs Playwright 스모크(Chrome/WebKit)
tests/react-browser.cjs React 회귀(모의 API·Chrome/WebKit)
.env.example            환경 변수 템플릿
RELEASE.json            배포 기준 해시·백업·검증 기록
DESIGN_PLAN.md / DESIGN_REVIEW.md / FIX_REPORT.md / FRONTEND_QA.md  설계·검토·수정·화면점검 기록
```

## 개발과 테스트

```sh
venv/bin/pip install -r requirements-dev.txt
venv/bin/python -m pytest -q
# 기대: 31 passed

cd frontend
npm install
npm run check
npm run test
# 기대: 6 passed
npm run build
# static/react/ 재생성. 프런트 변경은 빌드 후 스테이징에 함께 반영
```

- 테스트는 임시 DB와 가짜 AI 응답을 사용하므로 운영 데이터·유료 API에 접근하지 않습니다
- 검증 범위: 권한 격리, 수식 부호 보존, 인용 검증, 로그인 제한·Origin 차단, 일일 한도 원자 예약, 중복 채점 1회 과금, 작업 재시도·409·404, 본문 revision과 삭제, 마이그레이션·무결성
- 프런트 구문 검사:

```sh
node --check static/assets/liquid-glass.js
node --check static/assets/vendor/avenra-liquid-glass/optics.min.js
```

- 브라우저 스모크(선택, Playwright 별도 설치):

```sh
TEST_USER=... TEST_PASSWORD=... BASE_URL=http://127.0.0.1:5086 node tests/glass-browser.cjs
# React 회귀(모의 API, 실제 계정·유료 호출 없음). static/ 을 http.server로 서빙 후 실행
python3 -m http.server 5188 --directory static
BASE_URL=http://127.0.0.1:5188 node tests/react-browser.cjs
```

격리 실행 예시:

```sh
cp .env.example /tmp/onstudy-test.env
# /tmp/onstudy-test.env에 테스트용 APP_USERS 설정
DB_PATH=/tmp/onstudy-test.db venv/bin/python app.py
```

## 직접 운영하기

> 2026-10-24부터 운영 서비스는 Cloudflare Workers + D1에서 실행됩니다. 배포·운영은 [worker/README.md](worker/README.md)를 보세요. 아래는 이전 서버(Flask) 운영 절차입니다.

기준: 서버 `/srv/history-study`, HTTPS는 Nginx, 앱은 Gunicorn 1 worker / 8 threads로 `127.0.0.1:5000`에만 바인딩합니다.
`deploy/history-study.service`가 실제 운영 템플릿이며, Caddy 예시는 참고용입니다.

```sh
# 1) 서버 소스를 로컬에 가져오기 (로컬 변경은 사전 백업)
rsync -av --exclude .env --exclude .secret_key --exclude 'data.db*' --exclude venv --exclude __pycache__ \
  sourity:/srv/history-study/ ./

# 2) 테스트
venv/bin/pip install -r requirements-dev.txt
venv/bin/python -m pytest -q

# 3) 스테이징에 먼저 반영 (DB·비밀 제외). 프런트 변경은 먼저 frontend에서 npm run build
rsync -av --exclude '__pycache__' --exclude '.pytest_cache' \
  app.py static deploy tests README.md requirements.txt requirements.lock requirements-dev.txt \
  .env.example .gitignore FIX_REPORT.md DESIGN_PLAN.md DESIGN_REVIEW.md FRONTEND_QA.md RELEASE.json \
  sourity:/home/ubuntu/history-study-staging/
```

프런트만 바뀌었고 `app.py/requirements/deploy/*.service` 해시가 동일하면 서비스 재시작 없이 정적 파일 원자 교체로 충분합니다.
백엔드·의존성·서비스 파일이 바뀌면 아래 전체 반영을 사용하세요.

```sh
# 서버에서 실행 (deploy/release.sh와 동일 순서)
sudo systemctl stop history-study
/srv/history-study/venv/bin/python deploy/backup.py --source /srv/history-study/data.db --destination /home/ubuntu/history-study-backups
# 스테이징→운영 rsync, 권한 600 적용, 서비스 설치
sudo systemctl daemon-reload
sudo systemctl start history-study
for i in $(seq 1 20); do curl -fsS http://127.0.0.1:5000/api/health && break; sleep 1; done
curl -fsS https://study.sourity.com/api/health
journalctl -u history-study -n 50 --no-pager
```

주의:

- 진행 중 작업이 없는 시간에 배포하세요
- Gunicorn worker를 늘리거나 자동 recycling을 켜지 마세요(큐·예산 소유권 깨짐)
- Nginx는 `client_max_body_size 80m`, `proxy_read/send_timeout 180s`를 유지하세요
- `/api/health`는 DB 연결까지 확인합니다

## 백업과 복구

- `deploy/backup.py`는 SQLite backup API로 일관 스냅샷을 만들고 `integrity_check`와 재열기를 검증합니다
- `history-study-backup.timer`는 매일 `Asia/Seoul` 03:00경 실행(최대 5분 지연), 최근 30개 유지
- 경로: `/home/ubuntu/history-study-backups` (`daily-*.db`, `release-*/source.tgz`)
- 동일 서버 백업이므로 디스크 전체 장애 대비 외부 복제는 별도로 필요합니다

```sh
sudo systemctl start history-study-backup.service
systemctl list-timers history-study-backup.timer
```

복구 순서:

1. 서비스 중단 후 현 `data.db`, `data.db-wal`, `data.db-shm`을 별도 보관
2. 검증된 `daily-*.db`를 `data.db`로 복사
3. 소유자 `ubuntu:ubuntu`, 권한 `600` 확인 후 재시작
4. 코드 롤백만으로 스키마는 되돌아가지 않으므로 마이그레이션 전 소스+DB 백업을 함께 보존하세요

## 보안

- `.env`, `.secret_key`, `data.db`는 권한 600, `UMask=0077`. rsync·Git에 포함하지 마세요(`.gitignore` 참조)
- 세션 쿠키는 `HttpOnly/Lax`, 30일. 운영 HTTPS에서만 `COOKIE_SECURE=1`
- 비밀번호 변경·`SECRET_KEY` 교체 시 기존 세션은 다음 요청에서 무효화됩니다
- 로그인·가입·비밀번호 변경은 테이블 기반 rate limit, GET 제외 API는 Origin 검사
- systemd는 `NoNewPrivileges/PrivateTmp/ProtectSystem=strict`, 쓰기 경로는 `/srv/history-study`로 제한
- KaTeX만 CDN(`cdn.jsdelivr.net`)이며, 유리 굴절 코어는 로컬 벤더라 외부 스크립트 의존이 없습니다

## 제한과 주의

- AI 문항의 의미적 품질은 테스트하지 않습니다. 과목별 별도 평가가 필요합니다
- 복습 수치는 참고용이며 정교한 숙련도·학습 효과 측정치가 아닙니다
- 중단된 AI 요청의 청구 여부는 확정할 수 없어 예약 예산을 유지합니다(환불되지 않음)
- 자동 외부 장애 알림·외부 백업 전송은 별도 설정이 필요합니다
- Safari 실기기·유료 AI 생성 전수 검증은 배포마다 수행되지 않습니다. 변경 후 체크리스트(`LIQUID_GLASS_CHECKLIST.md`)를 사용하세요

## 자주 묻는 질문

**Q. 가입을 열려면?**
`SIGNUP_CODE=우리집-2026`만 설정하면 초대 가입이 켜집니다. 완전 공개는 `SIGNUP_ENABLED=1`을 명시하세요.

**Q. 퀴즈가 부족하다고 나와요.**
`missing:{유형:개수}`는 모델이 해당 유형을 충분히 만들지 못한 뜻입니다. `그대로 풀기` 또는 개수 조정 후 재생성하세요.

**Q. 새로고침 후 작업이 사라졌나요?**
사라지지 않습니다. 단원 목록의 작업 확인 버튼 또는 같은 화면 재진입 시 `Idempotency-Key` 기반으로 같은 `job_id`를 조회합니다.

**Q. 틀린 문제를 통계에서 빼려면?**
답안 해설의 `복습 통계에서 제외`를 누르세요. 해당 문항은 복습 미터·오답 재출제에서 제외됩니다.

**Q. 본문을 고치면 기존 문제가 사라지나요?**
사라지지 않고 보존되지만, revision 문제의 신규 채점·통계 반영은 중단됩니다. 새 문제는 새 본문으로 만드세요.

## 라이선스

저장소 루트에 별도 `LICENSE` 파일이 없으므로, 전체 앱의 재배포·2차 이용은 저장소 소유자에게 문의하세요.
동봉된 `static/assets/vendor/avenra-liquid-glass/`만 MIT이며 `LICENSE`·`README.md`에 고지된 대로 이용할 수 있습니다.
