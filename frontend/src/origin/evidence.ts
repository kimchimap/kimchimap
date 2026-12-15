import type { components } from "../api/generated";

type EvidenceKind = NonNullable<
  components["schemas"]["SearchRequest"]["evidenceKinds"]
>[number];

export const searchEvidenceNames = {
  SIGNBOARD_OBSERVATION: "원산지 표시판 관찰",
  USER_SUBMISSION: "이용자 제출 자료",
  SUPPLY_VERIFICATION: "납품 원산지 검증 자료",
} satisfies Record<EvidenceKind, string>;

export const evidenceNames: Record<string, string> = {
  ...searchEvidenceNames,
  ASSOCIATION_DESIGNATION: "협회 지정",
};
