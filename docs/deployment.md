# 운영 배포와 알림

2026-12-15 사용자 명시 지시로 main 브랜치 배포와 Discord 알림을 도입했다. 근거와 대안은 [결정 기록](decisions/0021-deploy-pipeline.md)에 있다. 이 문서의 내용 중 실제 서버 접속, 실제 GitHub Actions 실행, 실제 Discord 전송은 아직 한 번도 실행하지 않았다. 로컬에서 확인한 범위는 [작업 기록](plans/completed/deploy-pipeline.md)에 적었다.

## 구성

```text
main push ──▶ GitHub Actions (.github/workflows/deploy.yml)
               ├─ 바뀐 범위 계산      마지막으로 성공한 실행과 비교
               ├─ 검사와 이미지       바뀐 서비스만, 서버와 같은 CPU의 러너에서
               │    └─ ghcr.io/kimchimap/kimchimap-<api|web|db>:<커밋 SHA>
               ├─ 서버 재배포         SSH로 infra/prod/deploy.sh 실행
               └─ Discord 알림        성공은 운영 봇, 실패는 에러 봇(로그 파일 첨부)

운영 서버 한 대 (Oracle Cloud, Docker Compose)
  인터넷 ─80/443─▶ web  Caddy: 화면 파일, HTTPS 인증서 자동 발급, /api 전달
                     │
                     ▼
                    api  Spring Boot, 루트가 아닌 사용자, 읽기 전용 파일 시스템
                     ├─▶ db     PostgreSQL 18.7 + PostGIS 3.6.4 (자체 이미지)
                     ├─▶ redis  Redis 8.10.1, 비밀번호 필수
                     └─▶ media 볼륨 (웹 루트 밖의 비공개 사진)
```

- 바깥에 여는 포트는 web의 80, 443(TCP와 HTTP/3용 UDP)뿐이다. db와 redis는 호스트 포트가 없고 바깥 인터넷으로 나가지 못하는 내부 네트워크에만 붙는다.
- api는 web 컨테이너의 고정 주소 `10.250.77.2` 한 대가 보낸 전달 헤더만 믿는다. 요청 제한이 프록시 주소가 아니라 실제 클라이언트 주소로 동작한다.
- 볼륨: `postgres-data`, `redis-data`, `media`, `caddy-data`(인증서), `caddy-config`. 컨테이너를 바꿔도 남는다.
- 모든 컨테이너는 `restart: unless-stopped`와 상태 확인을 가진다.

## 필요한 GitHub secrets와 variables

값은 저장소 소유자가 터미널에서 직접 넣는다. 값은 프롬프트에 입력하며 명령 기록에 남지 않는다. 비밀값을 문서·코드·커밋·대화에 쓰지 않는다.

```sh
gh secret set PROD_HOST --repo kimchimap/kimchimap
gh variable set DEPLOY_ARCH --repo kimchimap/kimchimap --body arm64
```

| 이름 | 종류 | 필수 | 뜻 | 형식 예시 | 값의 출처 |
| --- | --- | --- | --- | --- | --- |
| `PROD_HOST` | secret | 필수 | 운영 서버의 공인 IP 또는 호스트 이름 | `203.0.113.10` | 사용자 |
| `PROD_SSH_USER` | secret | 필수 | SSH 접속 계정. Docker를 실행할 수 있어야 한다 | `ubuntu` 또는 `opc` | 사용자 |
| `PROD_SSH_KEY` | secret | 키와 비밀번호 중 하나 이상 | 위 계정으로 접속하는 SSH 개인 키 파일 전체(`.pub`가 아닌 쪽). 있으면 키로 먼저 인증한다 | 첫 줄에 `PRIVATE KEY`가 들어 있는 파일 | 사용자(아래 절차) |
| `PROD_SSH_PASSWORD` | secret | 키와 비밀번호 중 하나 이상 | 위 계정의 비밀번호. 키 인증 뒤 서버가 비밀번호를 더 요구하면 이 값으로 답하고, 키가 없으면 이 값만으로 접속한다 | 길고 무작위인 문자열 | 사용자 |
| `PROD_SSH_KEY_PASSPHRASE` | secret | 선택 | 개인 키에 걸린 암호. 없으면 키 암호를 물을 때 `PROD_SSH_PASSWORD`로 답한다 | 키를 만들 때 정한 암호 | 사용자 |
| `PROD_SSH_PORT` | secret | 선택 | SSH 포트. 없으면 22 | `22` | 사용자 |
| `PROD_SSH_KNOWN_HOSTS` | secret | 선택(권장) | 서버 호스트 키. 있으면 엄격 검사, 없으면 처음 본 키를 받아들이고 경고한다 | `203.0.113.10 ssh-ed25519 AAAA…` | 사용자(아래 절차) |
| `GHCR_USERNAME` | secret | 필수 | 서버가 이미지를 받을 때 쓰는 GitHub 계정 이름 | `octocat` | 사용자 |
| `GHCR_TOKEN` | secret | 필수 | 위 계정의 토큰. `read:packages` 권한만 준다 | classic 토큰 | 사용자 |
| `DB_PASSWORD` | secret | 필수 | PostgreSQL 관리자(`postgres`) 비밀번호. 16자 이상 | 무작위 문자열 | 사용자 |
| `REDIS_PASSWORD` | secret | 필수 | Redis 비밀번호. 16자 이상 | 무작위 문자열 | 사용자 |
| `PUBLIC_ORIGIN` | secret | 필수 | 서비스 공개 주소. 경로 없는 HTTPS 주소 | `https://kimchimap.example` | 사용자 |
| `KAKAO_CLIENT_ID` | secret | 필수 | 카카오 REST API 키 | 카카오 콘솔 값 | 사용자 |
| `KAKAO_CLIENT_SECRET` | secret | 필수 | 카카오 로그인 Client Secret | 카카오 콘솔 값 | 사용자 |
| `KAKAO_JAVASCRIPT_KEY` | secret | 필수 | 카카오 JavaScript 키. 프론트 빌드에 들어가 브라우저에 전달된다 | 카카오 콘솔 값 | 사용자 |
| `DISCORD_OPS_WEBHOOK_URL` | secret | 필수 | 운영 봇 채널 웹훅. 가입·탈퇴와 배포 완료 | `https://discord.com/api/webhooks/…` | 등록됨 |
| `DISCORD_ERROR_WEBHOOK_URL` | secret | 필수 | 에러 봇 채널 웹훅. 서버 오류와 배포 실패 | `https://discord.com/api/webhooks/…` | 등록됨 |
| `DEPLOY_ARCH` | variable | 선택 | 서버 CPU. 없으면 `arm64`, 다른 값은 `amd64` | `arm64` | 사용자 |
| `KEEP_IMAGES` | variable | 선택 | 서버에 남길 서비스별 이미지 태그 수. 없으면 3 | `3` | 사용자 |

`DB_PASSWORD`, `REDIS_PASSWORD`를 비롯한 값에는 작은따옴표와 줄바꿈을 쓸 수 없다. 배포 스크립트가 이름만 알려 주고 거부한다.

서버에서 자동으로 만들어지는 값은 GitHub에 넣지 않는다. 서버에 없을 때만 최초 1회 생성해 `~/kimchimap/secrets`(권한 700)에 두고 이후 재사용한다.

| 서버 생성 값 | 뜻 |
| --- | --- |
| `MIGRATOR_PASSWORD` | Flyway가 쓰는 `kimchimap_migrator` 계정 비밀번호 |
| `APP_PASSWORD` | 앱이 쓰는 `kimchimap_app` 계정 비밀번호(DML만 가능) |
| `SEARCH_CURSOR_SECRET` | 검색 페이지 cursor 서명 비밀 |
| `OTP_ENCRYPTION_KEY` | DB에 넣는 관리자 OTP 비밀의 암호화 키. 잃어버리면 관리자마다 OTP 연결을 지우고 다시 연결해야 한다 |
| `JWT_KEY_ID`, `jwt-private.jwk` | 서비스 JWT 서명용 RSA 3072 개인 키와 식별자 |

secrets가 하나라도 없으면 workflow가 초반의 `필요한 secrets 확인` 단계에서 빠진 이름만 출력하고 실패한다.

## 최초 서버 준비

1. CPU 확인: `uname -m`. `aarch64`면 variable `DEPLOY_ARCH`를 `arm64`(기본값)로, `x86_64`면 `amd64`로 둔다. 맞지 않으면 배포 스크립트가 어느 값으로 바꿔야 하는지 알려 주고 멈춘다.
2. Docker 확인: `docker --version`, `docker compose version`. 없으면 [Docker 공식 설치 안내](https://docs.docker.com/engine/install/)를 따른다. 접속 계정이 `docker info`를 실행할 수 있어야 한다. `sudo usermod -aG docker <계정>` 뒤 다시 로그인하거나, 비밀번호 없는 sudo가 있으면 스크립트가 `sudo -n docker`를 쓴다.
3. 방화벽: Oracle Cloud 콘솔의 보안 목록(또는 네트워크 보안 그룹)에서 수신 TCP 80, TCP 443을 연다. HTTP/3를 쓰려면 UDP 443도 연다. Oracle이 제공하는 이미지에는 호스트 방화벽 규칙이 따로 있으므로 접속되지 않으면 Ubuntu는 `sudo iptables -L INPUT --line-numbers`, Oracle Linux는 `sudo firewall-cmd --list-all`로 확인한다. 5432, 6379, 8080은 열지 않는다.
4. 도메인: DNS A 레코드를 서버 공인 IP로 연결한다. `PUBLIC_ORIGIN`을 `https://도메인`으로 등록한다. 인증서는 web 컨테이너가 처음 접속을 받을 때 자동으로 받으므로 80과 443이 열려 있고 DNS가 서버를 가리켜야 한다.
5. 카카오 콘솔: 플랫폼 도메인에 `https://도메인`을, 로그인 Redirect URI에 `https://도메인/api/v1/auth/callback/kakao`를 추가한다. 로컬용 `http://localhost:5173` 설정은 그대로 둔다.
6. 호스트 키 등록(권장): 서버에서 `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`로 지문을 확인하고, 내 컴퓨터에서 `ssh-keyscan -p 22 -t ed25519 <서버 주소> > known_hosts.txt`의 지문이 같은지 비교한 뒤 `gh secret set PROD_SSH_KNOWN_HOSTS --repo kimchimap/kimchimap < known_hosts.txt`로 등록한다. 등록하지 않으면 첫 접속에서 중간자가 끼어들어도 알 수 없다.
7. 첫 배포: secrets를 모두 넣은 뒤 Actions의 `deploy` workflow를 `force_all`을 켜고 수동 실행한다. 세 이미지를 모두 만들고 서버 전용 비밀과 DB를 처음 초기화한다.

SSH 접속은 서버 설정에 맞춰 세 가지로 동작한다. `PROD_SSH_KEY`만 있으면 키로, `PROD_SSH_PASSWORD`만 있으면 비밀번호로, 둘 다 있으면 키로 먼저 인증한 뒤 서버가 요구하는 비밀번호를 이어서 답한다. 서버가 키를 먼저 확인하는데 비밀번호만 등록하면 `Permission denied (publickey)`로 실패한다(2026-12-16 첫 배포에서 확인). 이때는 키를 등록한다. ssh가 묻는 값은 러너 임시 폴더의 응답 스크립트가 환경 변수에서 읽어 답하고, 키 파일과 응답 스크립트는 단계가 끝나면 지운다.

- 배포 전용 키 만들기(내 컴퓨터): `ssh-keygen -t ed25519 -C kimchimap-deploy -f kimchimap_deploy`. 키 암호를 정했으면 `PROD_SSH_KEY_PASSPHRASE`도 등록한다.
- 서버에 공개 키 등록: `ssh-copy-id -i kimchimap_deploy.pub <계정>@<서버 주소>` 또는 `kimchimap_deploy.pub`의 한 줄을 서버의 `~/.ssh/authorized_keys`에 덧붙인다.
- 개인 키를 secret으로 등록: `gh secret set PROD_SSH_KEY --repo kimchimap/kimchimap < kimchimap_deploy`
- 등록한 뒤 내 컴퓨터의 `kimchimap_deploy` 파일은 안전한 곳에 두거나 지운다. 저장소에 넣지 않는다.

인스턴스를 만들 때 받은 기존 키를 그대로 등록해도 되지만, 배포 전용 키를 따로 두면 유출됐을 때 그 키만 지우면 된다. 비밀번호 접속은 키보다 추측 공격에 약하므로 서버 설정을 바꿔 가며 쓰는 것은 권하지 않는다.

## 배포 흐름

1. **바뀐 범위 계산**: 직전 커밋이 아니라 이 workflow가 main에서 마지막으로 성공한 실행의 커밋과 비교한다. 실패한 배포에 들어 있던 변경을 다음 실행이 빠뜨리지 않는다. 성공 기록이 없거나 `force_all`이면 전부 배포한다.

   | 바뀐 경로 | 결과 |
   | --- | --- |
   | `backend/**` | api 검사·이미지·재배포 |
   | `frontend/**`, 루트 `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` | web 검사·이미지·재배포 |
   | `infra/prod/db/**`, `infra/init-roles.sh` | db 이미지·재배포(잠깐 끊긴다) |
   | `infra/prod/compose.yaml`, `infra/prod/deploy.sh` | 이미지 없이 운영 구성만 반영 |
   | `.dockerignore` | 세 이미지 모두 |
   | 그 밖(문서, 하네스 등) | 아무것도 배포하지 않는다 |

2. **검사와 이미지**: 바뀐 서비스마다 Dockerfile의 `check` 단계를 먼저 돌린다. 백엔드는 컴파일, DB 없이 도는 단위 테스트와 아키텍처 테스트, 실행 JAR 빌드다. 프론트는 타입 검사, 린트, 단위 테스트이고 이어서 번들을 빌드한다. 통과한 것만 `GITHUB_TOKEN`으로 GHCR에 올린다.
3. **서버 재배포**: `compose.yaml`과 `deploy.sh`를 서버의 `~/kimchimap`에 올리고 `deploy.sh deploy`를 실행한다. 비밀값은 명령 인자가 아니라 표준 입력으로 보내고 서버의 권한 600 파일에 저장한다. 스크립트는 GHCR 로그인 → 바뀐 서비스 이미지만 pull → 바뀐 서비스만 `docker compose up -d` → 상태 확인 → 실패하면 직전 태그로 되돌림 → 이미지 정리 → GHCR 로그아웃 순으로 동작한다. 바뀌지 않은 서비스의 컨테이너는 다시 만들지 않는다.
4. **알림**: 성공하면 운영 봇에 배포한 것, 커밋 제목, 실행 링크를 보낸다. 실패하면 에러 봇에 실패한 작업 이름과 그 작업의 로그 원문 전체를 파일로 첨부한다.

통합 테스트와 브라우저 검사는 이 workflow에 넣지 않았다. dev에 병합하기 전에 로컬 하네스의 `./scripts/harness verify`가 실제 PostGIS·Redis 통합, 계약, 성능, 브라우저 검사를 모두 실행하기 때문이다. 배포 workflow는 필수적인 빠른 검사만 맡는다.

같은 시각에 배포는 하나만 실행된다(`concurrency`). 서버에서도 잠금 파일로 겹침을 막는다. 같은 태그로 다시 실행해도 안전하다.

## 되돌리기

- 자동: 새 컨테이너가 상태 확인(`/api/v1/system/status`와 화면 파일)을 통과하지 못하면 스크립트가 그 서비스를 직전 태그로 되돌리고 실패로 끝낸다. 에러 봇이 로그를 받는다.
- 수동: 서버에서 `bash ~/kimchimap/deploy.sh rollback api`(또는 `web`, `db`). 현재와 직전 태그를 맞바꾼다. `bash ~/kimchimap/deploy.sh status`는 서비스별 현재·직전 태그를 보여 준다.
- 한계: Flyway 마이그레이션은 앞으로만 진행한다. 새 버전이 DB 구조를 바꾼 뒤에는 이전 api 이미지가 동작하지 않을 수 있다. 구조를 바꾸는 변경은 이전 버전과 함께 동작하도록 나눠서 배포한다.
- 처음 배포가 실패하면 되돌릴 태그가 없다. 서버에서 `docker compose -p kimchimap --env-file ~/kimchimap/runtime.env -f ~/kimchimap/compose.yaml logs api`로 원인을 본다. 저장소가 공개이므로 컨테이너 로그는 Actions 로그로 내보내지 않는다.
- 상태 확인이 실패하면 스크립트가 어느 검사가 실패했는지와 web 컨테이너의 네트워크·포트 연결을 로그에 남긴다. 포트 충돌처럼 시작 단계에서 실패한 컨테이너는 네트워크 설정이 덜 된 채 남을 수 있어, 다음 배포가 시작 전에 그런 컨테이너를 지우고 새로 만든다(2026-12-16 운영 서버에서 80번 포트 충돌 뒤 확인). 호스트에 80·443을 쓰는 다른 웹 서버가 있으면 web 컨테이너가 뜨지 못한다.

## 관리자 계정

관리자는 가입 화면이 없다. 서버에 접속해 아래 명령으로 DB에 직접 넣는다. 비밀번호는 명령에 적지 않고 물어볼 때 입력한다.

```sh
bash ~/kimchimap/deploy.sh admin create <아이디>
```

아이디는 영문 소문자, 숫자, `.`, `_`, `-`로 4~40자, 비밀번호는 12자 이상이다. 만든 뒤 `https://도메인/admin/login`에서 로그인하면 첫 로그인에서 Google OTP 연결 화면이 나온다. 연결한 다음부터는 비밀번호와 인증번호를 모두 확인한다. 같은 계정으로 좋아요, 제보, 오류 신고도 쓸 수 있다.

| 명령 | 쓰는 때 |
| --- | --- |
| `admin password <아이디>` | 비밀번호를 바꿀 때. 로그인돼 있던 기기는 모두 로그아웃된다 |
| `admin reset-otp <아이디>` | 휴대전화를 잃어버리거나 바꿨을 때. 다음 로그인에서 OTP를 다시 연결한다 |
| `admin suspend <아이디>`, `admin activate <아이디>` | 계정을 정지하거나 다시 쓸 때 |

만든 직후 첫 로그인을 바로 끝낸다. OTP를 연결하기 전에는 비밀번호를 아는 사람이 먼저 연결할 수 있다.

## 이미지와 로그 보존

- 이미지: 서비스마다 최근에 배포한 3개 태그만 남긴다. 개수는 variable `KEEP_IMAGES`로 바꾼다. 실행 중인 태그와 컨테이너가 쓰는 이미지는 지우지 않는다. 배포에 실패한 이미지는 바로 지운다. 이어서 dangling 이미지와 빌드 캐시를 정리한다. 서버를 다른 프로젝트와 함께 쓴다면 `PRUNE_SHARED=0`을 주면 이 서비스의 이미지만 정리한다.
- 컨테이너 로그: `json-file` 드라이버로 컨테이너마다 10MB 파일 5개까지만 남는다.
- 서버 상태 파일: `~/kimchimap/state`에 서비스별 `current`, `previous`, `history`(최근 20개)를 둔다.
- GHCR에 올라간 이미지는 자동으로 지우지 않는다. 쌓이면 패키지 설정에서 정리한다.

## 서버의 파일

| 경로 | 권한 | 내용 |
| --- | --- | --- |
| `~/kimchimap/compose.yaml`, `deploy.sh` | 700 폴더 | 배포 때마다 저장소의 `infra/prod`에서 올린다 |
| `~/kimchimap/runtime.env` | 600 | compose가 읽는 값. 스크립트가 매번 다시 만든다 |
| `~/kimchimap/secrets/provided.env` | 600 | GitHub secrets로 받은 값 |
| `~/kimchimap/secrets/generated.env` | 600 | 서버에서 한 번 만든 값 |
| `~/kimchimap/secrets/jwt-private.jwk`, `redis.conf` | 644(폴더 700) | 컨테이너의 루트가 아닌 사용자가 읽어야 해서 파일은 644, 접근 통제는 폴더가 맡는다 |

`DB_PASSWORD`와 서버 생성 DB 비밀번호는 빈 DB 볼륨을 처음 초기화할 때만 적용된다. 이후 secret 값만 바꿔서는 DB의 비밀번호가 바뀌지 않으므로 DB에서 `ALTER ROLE`로 함께 바꿔야 한다. `secrets` 폴더를 지우면 JWT 서명 키가 새로 만들어져 모든 로그인이 풀리고 DB 접속도 실패한다.

## 알림 종류

| 봇 | 보내는 곳 | 내용 |
| --- | --- | --- |
| 운영 봇 | 백엔드 | 신규 가입, 탈퇴가 커밋된 뒤에 사실과 현재 전체 회원 수(탈퇴 제외). 회원 테이블에 이메일·닉네임이 없어 포함하지 않는다 |
| 운영 봇 | workflow | 배포 완료: 배포한 서비스, 커밋 제목, 실행 링크 |
| 에러 봇 | 백엔드 | 처리되지 않은 예외(HTTP 500), 의존 서비스 실패(503), 예약·비동기 작업 예외, 그 밖의 ERROR 로그. 스택 트레이스 원문 전체, 요청 메서드와 경로, 추적 ID, 시각, 앱 버전 |
| 에러 봇 | workflow | 배포 실패: 실패한 작업 이름과 로그 원문 파일 |

백엔드 알림은 요청 흐름과 분리된 전용 스레드와 제한된 큐로 보낸다. 큐가 가득 차면 버리고 다음 알림에 버린 건수를 적는다. 같은 오류는 5분 동안 한 번만 보내고 반복 횟수를 묶어 알린다. Discord의 429 응답과 남은 횟수 헤더를 따른다. 알림 전송의 실패는 경고 로그로만 남기고 다시 알림으로 돌아오지 않는다. 토큰, 쿠키, Authorization, JWT 모양 문자열, 웹훅 주소, 비밀번호처럼 보이는 값은 가려서 보낸다. 가림 규칙은 [보안](security.md)에 있다. 웹훅 환경 변수가 비어 있으면 해당 알림은 꺼진다. 로컬과 테스트의 기본값은 꺼짐이다.

## 아직 하지 않은 것

- DB와 사진의 백업, 복구 연습. 볼륨은 서버 한 대에만 있다.
- 실제 카카오 지도에서 CSP 위반이 없는지 확인. 첫 배포 뒤 브라우저 콘솔을 본다.
- 무중단 교체. 컨테이너를 바꾸는 몇 초 동안 요청이 실패할 수 있다.
- AMD64 서버와 SELinux가 켜진 Oracle Linux에서의 동작. 로컬 ARM64 Docker에서만 기동해 봤다. SELinux가 파일 마운트를 막으면 `secrets` 폴더의 레이블을 조정해야 한다.
