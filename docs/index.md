# 개발 문서 목차

첫 순서: [제품 범위](product.md) → [요구사항 추적](requirements.md) → [후속 구현 계획](plans/active/service-implementation.md).

- [아키텍처](architecture.md), [데이터 모델](data-model.md), [원산지 품질/판정](data-quality.md)
- [API 계약](api.md), [화면/UX](frontend.md), [애니메이션·로딩](motion.md), [보안](security.md), [제보 상태 전이](reports.md)
- [수집 설계](ingestion.md), [소스 조사](data-sources.md), [연동 현황](integrations-status.md)
- [로컬 실행](local-development.md), [테스트 수용 목록](testing.md), [실제 검증 결과](validation.md)
- [Git 절차](git-workflow.md), [버전/근거](versions.md), [서드파티 조건](third-party.md)
- [운영 배포와 알림](deployment.md), [배포 도입 결정](decisions/0021-deploy-pipeline.md)
- [가입 완료·마이페이지·랭킹 결정](decisions/0029-profile-mypage-ranking.md)
- [하네스 완료 기록](plans/completed/harness-bootstrap.md), [계획 양식](plans/template.md), [범위 결정](decisions/0001-harness-scope.md), [Git 기준점](decisions/0002-git-baseline.md), [CPU 지원 결정](decisions/0003-local-platform.md)

Codex는 루트 AGENTS.md와 작업 디렉터리의 지침을 함께 읽는다. [공식 AGENTS.md 안내](https://learn.chatgpt.com/docs/agent-configuration/agents-md)에 따라 짧은 실행 지침과 상세 문서를 분리한다. 외부 키·권한·데이터 허가를 지침만으로 획득했다고 해석하지 않는다.

현재 작업과 다음 단계는 [현재 계획](plans/active/service-implementation.md)을 따른다. 완료·대체된 구현 계획은 plans/completed에 이력으로 보관한다. 공간검색 측정은 [성능 기록](performance.md), 외부 검증은 [연동 현황](integrations-status.md)을 확인한다.
