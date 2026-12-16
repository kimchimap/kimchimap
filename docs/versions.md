# 버전 확인 기록

2026-09-07 공식 배포 메타데이터·호환 범위 조회 후 실제 설치·컴파일·테스트한 기반 버전이다. Preview·latest 태그·JDK preview는 사용하지 않는다. 세부 패키지는 pnpm lockfile과 Gradle BOM이 기준이다.

| 구성 | 고정 버전 | 공식 근거·선택 이유 |
| --- | --- | --- |
| Temurin OpenJDK | 25.0.4.1+1 LTS | [공식 릴리스](https://github.com/adoptium/temurin25-binaries/releases/tag/jdk-25.0.4.1%2B1), 플랫폼별 SHA256 검증, 시스템 Java 변경 없음 |
| Node | 24.20.0 LTS | [공식 배포](https://nodejs.org/dist/v24.20.0/), SHASUMS 검증, 지원 LTS 선택 |
| pnpm | 12.3.4 | [공식 배포](https://registry.npmjs.org/pnpm/12.3.4), packageManager 고정, 실행 버전 확인 |
| Spring Boot | 4.1.1 | [공식 호환](https://docs.spring.io/spring-boot/system-requirements.html), Java25/Gradle9 지원, 실제 서버·통합 테스트 |
| Gradle Wrapper | 9.7.1 | [공식 배포](https://services.gradle.org/versions/current), distribution과 Wrapper JAR SHA256 모두 확인 |
| springdoc | 3.1.1 | [공식 문서](https://springdoc.org/), Boot4.1.1 실제 OpenAPI 생성·타입 비교 |
| React / React DOM | 19.2.8 | [공식 버전](https://react.dev/versions), 실제 UI/Vitest/E2E |
| Vite / React plugin | 8.2.2 / 6.1.1 | [공식 가이드](https://vite.dev/guide/), 서로의 peer 범위 확인 |
| TypeScript | 5.9.3 | [공식 배포](https://registry.npmjs.org/typescript/5.9.3), openapi-typescript7.13.0의 ^5.x와 typescript-eslint8.69.0의 <6.1 공통 범위. 최신7/6을 비호환 조합으로 사용하지 않음 |
| React Router / TanStack Query | 8.3.1 / 5.102.8 | registry peer·Node 요구 확인, 실제 build |
| @sun-typeface/suit | 2.0.5 | [공식 배포](https://registry.npmjs.org/@sun-typeface/suit/2.0.5), 글꼴 파일 자체 제공, 실제 화면 확인 |
| PostgreSQL / PostGIS | 18.6 / 3.6.4 | postgis/postgis18-3.6 digest 고정, 실제 DB 확인 |
| Redis | 8.10.1 | digest 고정, 실제 인증·데이터 왕복 테스트 |
| Spotless / Java format / ktfmt | 8.10.2 / 1.36.1 / 0.64 | Maven/플러그인 배포 확인, 실제 포맷 실행 |
| ArchUnit | 1.5.0 | Maven 배포 확인, 실제 계층 검사 |
| Vitest / Playwright | 5.0.0 / 1.63.0 | 실제 단위·모바일/PC E2E |

Flyway12.4.0·JUnit6.0.3·Testcontainers2.0.5는 Boot BOM을 따른다. 버전을 불필요하게 덮어쓰지 않는다. PostgreSQL 드라이버와 Spring Security도 BOM 관리다.

Gradle distribution SHA256: `acd53f1edaf02f1a8ff99879f8a34b302661a057d9b063ae9e35b552f804d20a`.
Wrapper JAR SHA256: `7a9ce74cff467ca1bf60a4fcd9f05185acceda4d0f382434d393e17864262c5d`.
플랫폼별 Java/Node URL·checksum은 tools/harness/toolchains.json에 고정한다. pnpm12 네이티브 실행 파일 연결을 위해 공식 pnpm install.js만 명시 실행하며 앱 의존 lifecycle script는 자동 허용하지 않는다.

PostGIS 자체는 ARM64를 지원하지만 선택한 공식 Docker 태그의 manifest는 AMD64만 제공한다. [ADR0003](decisions/0003-local-platform.md)과 이미지 digest를 참조한다. ARM64 네이티브 PostGIS로 실행했다고 보고하지 않는다.

인증 추가 확인(2026-09-07): Spring Boot 4.1.1 BOM이 선택한 Spring Security OAuth2 JOSE/Resource Server 7.1.1, Nimbus JOSE JWT 10.9.1을 사용한다. Gradle 실제 의존성 트리를 확인했으며 직접 버전을 덮어쓰지 않았다. 근거: [Spring Security JWT 공식 문서](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html). PKCE S256·issuer·JWKS·client_secret_post는 [카카오 OIDC 공식 명세](https://developers.kakao.com/docs/ko/kakaologin/rest-api)에서 확인했고 OAuth 연결은 다음 작업이다.

카카오 지도 웹 SDK는 제공사가 운영하는 공식 dapi.kakao.com/v2/maps/sdk.js 로더를 사용한다. 자체 패키지 버전을 추측해 고정하지 않는다. 2026-09-08 공식 가이드·문서와 실제 SDK/타일 로딩을 확인했고 서비스의 잠금 파일과 별도로 외부 제공사의 변경 가능성을 관리한다. 내부 SDK 경계 테스트와 별도 실연동 검증이 필요하다. 이 지도 작업에서 Java·프론트 패키지 버전은 변경하지 않았다.

## 운영 이미지와 배포 도구

2026-12-16 Docker Hub의 공식 이미지 목록과 GitHub API에서 확인했다. 모두 버전 태그와 멀티 아키텍처 index digest로 고정했고 `linux/arm64`와 `linux/amd64`를 포함한다. 로컬 ARM64에서 세 이미지를 실제로 빌드하고 기동했다. AMD64 빌드는 실행하지 않았다.

| 구성 | 고정 버전 | 고정 값·근거 |
| --- | --- | --- |
| 백엔드 빌드 | eclipse-temurin 25.0.5.1_2-jdk-noble | `sha256:e1a6ad3d4280bd8c0e501c240b51c85534caf2322a2ae9156fc64ed263f3892f`, [공식 이미지](https://hub.docker.com/_/eclipse-temurin) |
| 백엔드 실행 | eclipse-temurin 25.0.5.1_2-jre-noble | `sha256:22979b66470fe2b26bfe2716793388ddcc131cc6965772f1d0383c8154138fdd` |
| 프론트 빌드 | node 24.20.0-trixie-slim, pnpm 12.3.4 | `sha256:50c3b2f6988dfc307b86e5301d69611af31f4789bdf232863b07d3b02fe55ae0`, [공식 이미지](https://hub.docker.com/_/node). 하네스와 같은 Node·pnpm |
| 웹 서버 | caddy 2.11.9-alpine | `sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0`, [공식 이미지](https://hub.docker.com/_/caddy). 빌드 중 `caddy validate` 실행 |
| 운영 DB | postgres 18.7-trixie + PostGIS 3.6.4 | `sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328`, [공식 이미지](https://hub.docker.com/_/postgres). PostGIS 패키지 `3.6.4+dfsg-2.pgdg13+1` |
| 운영 Redis | redis 8.10.1-alpine | 로컬과 같은 `sha256:becdda6c7f4b3fb42e42fd7f120bbf5c54c4caaaf16f26da24e4563d2c1f0576` |
| GitHub Actions | actions/checkout v7.0.1 | 커밋 `3d3c42e5aac5ba805825da76410c181273ba90b1`, GitHub API로 태그와 커밋을 확인 |
| workflow 검사 도구 | rhysd/actionlint 1.7.7 | 로컬 Docker에서 1회 실행, 저장소에 넣지 않음 |

로컬 기준과 다른 점은 다음과 같다. 운영 JRE는 로컬 도구의 25.0.4.1+1보다 패치가 높은 25.0.5.1+2다. 같은 25 LTS이며 이미지 빌드 안에서 단위 테스트가 이 버전으로 통과했다. 운영 PostgreSQL은 로컬 18.6보다 패치가 높은 18.7이다. PostGIS는 로컬과 같은 3.6.4를 쓴다. PGDG의 현재 저장소에는 3.7.0만 있어 [PGDG 보관 저장소](https://apt-archive.postgresql.org/)의 `trixie-pgdg-archive`에서 3.6.4를 버전 고정으로 설치한다. 3.7로 올리는 것은 로컬 이미지와 함께 따로 결정한다. 통합 테스트는 운영 DB 이미지로 실행하지 않았다.

러너는 `ubuntu-24.04`(AMD64)와 `ubuntu-24.04-arm`(ARM64)을 이름으로 고정했다. 러너에 들어 있는 `docker`, `gh`, `jq`, `curl`, `ssh`의 버전은 GitHub가 관리하며 고정하지 않는다. `sshpass`가 없으면 Ubuntu 저장소에서 설치한다.
