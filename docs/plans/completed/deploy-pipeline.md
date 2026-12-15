> 작업 이력입니다. 현재 범위·완료 여부·외부 미확인은 [현재 계획](../active/service-implementation.md)을 따릅니다.

# main 배포 workflow와 Discord 알림

- 목표: main에 반영되면 바뀐 쪽만 검사하고 Docker 이미지로 만들어 Oracle 서버에 다시 배포한다. 가입·탈퇴는 운영 봇으로, 서버 오류와 배포 실패는 에러 봇으로 Discord에 알린다.
- 범위 / 제외: 운영 이미지 3개와 compose 구성, 서버 배포 스크립트, workflow 하나, 백엔드 알림 기능, 하네스의 workflow 정책, 문서. 실제 서버 접속, 실제 GitHub Actions 실행, 실제 Discord 전송, secrets 등록, 도메인·DNS, 백업, 무중단 교체, 통합·브라우저 검사의 CI 실행은 제외한다.
- 수용 기준: 바뀐 서비스만 검사·빌드·재배포한다. 상태 확인에 실패하면 직전 태그로 되돌린다. 서버 이미지는 서비스별 최근 3개만 남고 실행 중인 태그는 지워지지 않는다. 비밀값이 명령 인자·로그·저장소에 남지 않는다. 알림 실패가 로그인·탈퇴·요청 처리에 영향을 주지 않는다. workflow는 하네스 정책을 통과한다.
- 현재 브랜치: feat/deploy-pipeline
- 기준 origin/dev 커밋: 1c83eaffb386fcd056ceb0399824e939f6ec82ea
- 관련 설계·요구 ID: R18, R04, R11, R13, [운영 배포와 알림](../../deployment.md), [보안](../../security.md)
- 완료한 작업:
  - 이미지: `backend/Dockerfile`, `frontend/Dockerfile`과 `Caddyfile`, `infra/prod/db/Dockerfile`, 루트 `.dockerignore`. 기반 이미지는 버전과 digest로 고정했다.
  - 운영 구성: `infra/prod/compose.yaml`(web만 80·443 공개, 내부 전용 데이터 네트워크, 볼륨, 상태 확인, 로그 회전), `infra/prod/deploy.sh`(바뀐 서비스만 교체, 상태 확인, 되돌리기, 이미지 보존, 서버 전용 비밀 1회 생성, 잠금).
  - workflow: `.github/workflows/deploy.yml`. 바뀐 범위 계산, 검사와 이미지, 서버 재배포, Discord 알림의 네 작업.
  - 백엔드: `notification` 패키지(웹훅 클라이언트, 회원 알림, 오류 알림, 민감값 가림, Logback 연결), 회원 가입 여부를 알려 주는 저장소 변경과 `MemberChange` 이벤트, 운영 프록시 설정과 신뢰 범위 검증, JWT 서명 키 생성 명령, HSTS 범위 통일.
  - 하네스: workflow 전면 금지를 `workflow_policy.py`의 정책 검사로 바꾸고 웹훅 주소 모양의 문자열을 커밋 훅에서 막는다. 하네스 테스트 6건 추가.
  - 문서: 배포 문서, 결정 기록, 보안·아키텍처·버전·테스트·Git·연동 현황·요구사항 갱신.
- 남은 작업: secrets 등록 뒤 `force_all` 수동 실행으로 첫 배포, 실제 알림 수신 확인, 카카오 콘솔의 운영 도메인 등록, 백업 정책.
- 중요한 결정과 ADR: [main 배포 workflow와 Discord 알림 도입](../../decisions/0021-deploy-pipeline.md). 외부 액션은 `actions/checkout` 하나, 검사는 Dockerfile의 `check` 단계, 비교 기준은 마지막으로 성공한 실행, 서버 전용 비밀은 서버에서 생성, 스택 트레이스는 에러 채널로만.
- 실행한 명령·날짜·exit code·실제 결과:
  - 2026-12-16 `./scripts/runtime backend/gradlew -p backend spotlessCheck test bootJar` exit 0. 단위 테스트 62건(22개 클래스), 실패·skip 0. 이전 40건에서 22건 늘었다.
  - 2026-12-16 `python3 -m unittest discover -s tools/harness/tests` exit 0, 37건(이전 31건). `./scripts/harness verify-harness` 결과는 [검증 기록](../../validation.md)에 있다.
  - 2026-12-16 workflow 정책 검사 위반 0건. `rhysd/actionlint:1.7.7`(Docker) exit 0, 지적 0건.
  - 2026-12-16 `docker compose --env-file infra/prod/runtime.env.example -f infra/prod/compose.yaml config --quiet` exit 0. `bash -n infra/prod/deploy.sh` exit 0. shellcheck 0.10.0은 오류 없이 참고 수준 지적만 냈다.
  - 2026-12-16 로컬 ARM64에서 세 이미지 빌드 exit 0. api 빌드 안에서 Gradle 단위 테스트 통과, web 빌드 안에서 타입 검사·린트·단위 테스트 19개 파일 83건 통과와 번들 빌드·`caddy validate` 통과. 호스트에서 프론트 검사를 따로 실행하지는 않았다.
  - 2026-12-16 운영 구성 전체를 고유 프로젝트 이름과 임시 포트(127.0.0.1:38080)로 기동. 결과는 [검증 기록](../../validation.md)에 있다. 최신 origin/dev로 옮긴 뒤 최종 내용으로 다시 빌드·기동해 전체 배포 exit 0, `/`와 `/api/v1/system/status` 200, Flyway 19건 적용을 확인했다. 그 뒤 origin/dev에 지도 핀 변경이 더 들어와 다시 옮겼고, 이때는 백엔드 단위 검사·하네스 검증·api와 web 이미지 빌드만 다시 실행했다(기동 시험은 다시 하지 않음). 시험 뒤 내가 만든 컨테이너·볼륨·네트워크·이미지만 지웠고 전역 정리는 하지 않았다.
  - 실행하지 않음: 통합 테스트(새 MemberNotificationIntegrationTest 포함), `./scripts/harness verify`, 브라우저 검사. 다른 작업자가 로컬 DB와 포트를 쓰고 있었다. AMD64 이미지 빌드도 실행하지 않았다.
- 외부 차단 사항: 서버 CPU 종류와 도메인이 확인되지 않았다. 필수 secrets 11개가 아직 등록되지 않았다(Discord 웹훅 2개는 등록됨).
- 다음에 이어서 실행할 작업: dev 병합 전에 `./scripts/harness verify`를 실행해 통합 테스트까지 통과를 확인한다. main 릴리스 전에 [배포 문서](../../deployment.md)의 secrets 표와 최초 서버 준비를 마친다. 첫 배포 뒤 브라우저 콘솔에서 CSP 위반과 지도 표시를 확인한다.
- 자기 검토·PR 상태: 비밀값을 다루지 않았고 실제 웹훅 주소·서버 주소를 어디에도 쓰지 않았다. push와 PR 생성은 하지 않았다.
