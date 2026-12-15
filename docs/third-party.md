# 서드파티 조건 장부

프로젝트 자체 라이선스 미선택. 현재 외부 코드 복사·실제 사진·외부 응답 fixture 반입 없음.
하네스는 Python 표준 라이브러리만 사용한다. pnpm은 실행 도구이며 앱 의존성은 잠금 파일과 Spring Boot BOM으로 관리한다.
PostGIS/PostgreSQL/Redis 컨테이너는 개발 환경에서 upstream 이미지로 실행하며 이미지 내용을 저장소에 재배포하지 않는다. Redis 8 계열의 라이선스 선택지와 구성 배포의 의무는 출시 전 공식 LICENSE를 확인한다. 컨테이너 사용이 우리 코드의 라이선스를 확정하지 않는다.

추가 시 항목: 이름/버전/공식 URL/라이선스/저작권자 원문/사용 방식/재배포 여부/표시 의무/확인일/검토자/증거. 지도 로고를 제거하지 않는다. 데이터의 저장·재게시·재배포는 코드 라이선스와 별도로 data-sources.md에서 관리한다.

기반 구현 추가: Gradle9.7.1 공식 Wrapper(배포 프로젝트 Apache-2.0) 생성 파일과 원래 헤더를 유지한다. Temurin은 GPLv2+Classpath Exception, Node와 React는 MIT, Spring Boot는 Apache-2.0. 개별 transitive dependency의 조건은 lockfile/BOM 기준 출시 전 전수 확인한다. 외부 이미지는 반입하지 않는다. 글꼴은 아래 패키지를 사용하고 OS 한국어 글꼴을 대체 글꼴로 둔다.

행정안전부 일반음식점 데이터: 2026-09-07 공식 페이지의 이용허락범위 제한 없음·무료 표기와 사용자 활용 승인에 근거해 로컬 DB 수집·공개 조회를 구현했다. 실제 응답·업소 덤프는 저장소에 포함하지 않는다. 합성 fixture는 직접 작성했다. 상세 조건은 [데이터 소스 장부](data-sources.md)에 기록한다.

글꼴(2026-12-15 확인): [@sun-typeface/suit 2.0.5](https://registry.npmjs.org/@sun-typeface/suit/2.0.5)의 SUIT Variable을 쓴다. Copyright (c) 2022, SUNN, Reserved Font Name SUIT이며 SIL Open Font License 1.1이다. 패키지의 LICENSE 원문을 확인했다. 글꼴 파일은 수정하지 않고 빌드 결과에 포함해 자체 제공하므로 배포물에 저작권·라이선스 고지를 포함해야 한다. 배포물 고지 추가는 출시 전 과제다.

운영 이미지(2026-12-16): 배포 workflow가 만드는 세 이미지는 upstream 이미지를 바탕으로 한다. `kimchimap-api`는 Eclipse Temurin JRE(GPLv2+Classpath Exception)와 Ubuntu, `kimchimap-web`은 Caddy(Apache-2.0)와 Alpine, `kimchimap-db`는 PostgreSQL(PostgreSQL License)·PostGIS(GPL-2.0-or-later)·Debian 패키지를 담는다. Redis는 공식 이미지를 그대로 받는다. 이미지를 GHCR에 올리는 것은 이 소프트웨어의 재배포에 해당할 수 있으므로 패키지를 공개로 바꾸기 전에 각 LICENSE의 고지 의무를 확인한다. 현재 패키지 공개 여부는 확인하지 않았다.
