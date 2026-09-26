# 온스터디

교재 본문으로 공부 가이드와 퀴즈를 만드는 Flask + SQLite 앱입니다.
AI의 인용문을 원문과 대조하지만 정답·해설의 의미적 정확도를 보장하지 않습니다.
단원 편집에서 책 사진을 최대 20장까지 선택하면 브라우저가 자동으로 압축하고, AI OCR 결과를 페이지 순서대로 본문 입력란에 추가합니다. 저장 전에 판독 결과를 확인·수정하세요.
문제 오류가 의심되면 답안 해설의 ‘복습 통계에서 제외’를 사용하세요.

## 실행

Python 3.12 이상을 사용합니다.

```sh
python3 -m venv venv
venv/bin/pip install -r requirements.lock
cp .env.example .env
# .env에 OPENAI_API_KEY 및 APP_USERS 설정
venv/bin/python app.py
```

로컬 개발은 http://127.0.0.1:5000 입니다. `.env`, `.secret_key`, DB는 환경별로 유지합니다.
관리자 계정은 APP_USERS에서 읽으며 환경파일은 권한 600으로 보관합니다.
관리자 비밀번호 변경 시 기존 로그인 세션은 다음 요청에서 무효화됩니다.
일반 가입은 기본 비활성화입니다. SIGNUP_CODE를 설정하면 초대 가입을 허용합니다.
공개 가입이 필요한 경우 SIGNUP_ENABLED=1을 명시합니다. 신규 비밀번호는 10~128자입니다.

## 데이터와 학습

- 단원·문제·풀이·내보내기는 계정별로 분리합니다.
- 이전 버전의 소유자 없는 공유 기록은 LEGACY_OWNER에 귀속됩니다. 기본값은 admin 계정이 있으면 admin, 아니면 첫 APP_USERS 계정입니다.
- 원래 공유 DB에는 작성자 정보가 없으므로 작성자를 자동 복원할 수 없습니다. 원본 DB 백업을 보존하세요.
- 본문·과목 변경은 revision을 증가시킵니다. 이전 문제·정답은 보존하되 이전 문제의 신규 채점과 복습 통계 반영은 중단합니다.
- 중복 답안은 최초 답안만 사용하며 기존 중복 행은 attempts_archive에 보존합니다.
- 복습 분석은 현재 본문의 주제별 최근 서로 다른 문제 20개를 사용합니다. 3문제 미만은 표본 부족, 60% 미만은 복습 권장입니다. 정교한 숙련도나 학습 효과 측정치는 아닙니다.
- 오답 재풀기는 선택지 순서를 바꿉니다. 잘못된 문항을 제외하면 복습 통계·오답 재출제에서 빠집니다.
- 본문 편집 초안은 사용자·단원별로 현재 브라우저 탭에 임시 저장됩니다. 로그아웃 시 초안을 지웁니다.
- AI 작업에는 본문이 외부 AI 제공자에게 전달됩니다. 개인정보를 제외하고 입력하세요.

## AI 작업과 한도

가이드·퀴즈·보충 요약 POST에는 Idempotency-Key가 필요합니다.
서버는 202 및 job_id를 반환하고 GET /api/jobs/<id>로 결과를 조회합니다.
같은 사용자와 같은 요청 키는 같은 결과를 반환하며 다른 내용으로 키를 재사용하면 409입니다.
화면은 이를 자동 처리합니다. 새로고침 후 단원 목록의 작업 확인 버튼에서 이어 확인할 수 있습니다.
퀴즈가 부족하게 생성되면 부족한 유형·개수를 알려 줍니다.

동시 작업 최대 2개, 사용자별 진행 작업 1개입니다. 운영 프로세스는 **1개**로 유지해야 합니다.
작업 결과는 SQLite에 저장하지만 재시작 시 실행 중 작업은 명시적인 실패로 종료합니다.
중단된 외부 AI 요청은 청구 여부를 확정할 수 없어 예약 예산을 유지합니다.
자동 공급자 재시도는 꺼져 있으며 각 호출은 최대 90초, 전체 작업은 다음 호출 시작 시 10분 예산을 검사합니다.

일일 호출 수와 토큰 예산은 DB 트랜잭션으로 호출 전에 예약합니다.
UTF-8 바이트 수 + 출력 한도 + 여유분으로 보수적으로 예약한 뒤 성공 시 실제 토큰으로 정산합니다.
실패 시 예약량은 유지합니다. 이는 금액 결제 한도가 아닌 애플리케이션의 토큰 예산입니다.
DAILY_TOKEN_LIMIT 기본 2,000,000 / USER_DAILY_TOKEN_LIMIT 기본 300,000.
MAX_AI_INPUT_BYTES 기본 120,000 / MAX_OUTPUT_TOKENS 기본 6,000.
날짜·일일 한도는 APP_TIMEZONE(기본 Asia/Seoul)을 사용합니다.

## 운영: ssh sourity

배포 기준은 서버 `/srv/history-study`입니다. HTTPS는 Nginx가 처리합니다.
앱은 Gunicorn 1 worker / 8 threads로 127.0.0.1:5000에만 바인딩합니다.
`deploy/history-study.service`가 실제 운영 서비스 템플릿입니다.
Caddy 예시는 이전 배포 참고 자료이며 현재 운영에는 사용하지 않습니다.

```sh
# 서버 소스를 먼저 로컬에 가져오기: 로컬 변경은 사전 백업
rsync -av --exclude .env --exclude .secret_key --exclude 'data.db*' --exclude venv --exclude __pycache__ \
  sourity:/srv/history-study/ ./

# 테스트
venv/bin/pip install -r requirements-dev.txt
venv/bin/python -m pytest -q

# 변경물을 별도 서버 폴더에서 먼저 검증. DB·비밀 설정을 rsync 하지 않음.
rsync -av app.py static deploy tests README.md requirements.txt requirements.lock requirements-dev.txt \
  sourity:/home/ubuntu/history-study-staging/
```

실제 반영 전 SQLite 백업을 만들고, 새 소스를 반영한 뒤 서비스 파일을 설치·재시작합니다.
진행 중인 작업이 없는 시간에 배포하세요. Gunicorn의 자동 worker recycling이나 다중 worker는 설정하지 마세요.

```sh
sudo systemctl daemon-reload
sudo systemctl restart history-study
curl -f http://127.0.0.1:5000/api/health
journalctl -u history-study -n 50 --no-pager
```

/api/health는 DB 연결도 확인합니다. 관리 화면에서 AI 상태별 호출 수를 확인할 수 있습니다.
자동 외부 장애 알림·외부 백업 전송은 별도 모니터링/저장소 설정이 필요합니다.

## 백업과 복구

`deploy/backup.py`는 SQLite backup API로 일관된 스냅샷을 만들고 integrity_check와 재열기를 검증합니다.
`history-study-backup.timer`가 매일 한국 시간 03시경 실행하며 최근 30개를 유지합니다.
경로: `/home/ubuntu/history-study-backups`. 동일 서버의 백업이므로 디스크 전체 장애에 대비한 외부 복제는 별도로 필요합니다.

```sh
sudo systemctl start history-study-backup.service
systemctl list-timers history-study-backup.timer
```

복구 시 서비스를 중단하고 현 DB·WAL·SHM을 별도 보관한 다음, 검증된 스냅샷을 data.db로 복사하고 소유자·권한을 확인해 재시작합니다.
코드 롤백만으로 스키마가 되돌아가지는 않으므로 마이그레이션 전 소스와 DB 백업을 함께 보존하세요.
사용자 JSON 내보내기는 개인 기록 열람용이며 서버 전체 복구 형식이 아닙니다.

## 검증 범위

테스트는 임시 DB와 가짜 AI 응답을 사용하므로 운영 데이터·유료 API에 접근하지 않습니다.
권한 격리, 부호 보존, 로그인 제한, 원자적 예산 예약, 중복 채점, 작업 재시도,
본문 버전과 삭제, 마이그레이션을 검증합니다. AI 문항의 의미적 품질은 별도 과목별 평가가 필요합니다.
