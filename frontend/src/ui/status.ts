export type StatusTone = "neutral" | "plain" | "warn" | "leaf" | "pepper";
type StatusKind = { label: string; tone: StatusTone; icon: string };

// 기호는 16×16 안에 그린다. 색을 못 보는 사람도 기호와 글자로 구분한다.
const clock =
  "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM7.2 4.5h1.6v3.2l2.1 1.6-1 1.3-2.7-2.1z";
const pencil =
  "M11.2 2.1a1.5 1.5 0 0 1 2.1 0l.6.6a1.5 1.5 0 0 1 0 2.1L6.4 12.3 3 13l.7-3.4z";
const check = "M6.3 12.6 2 8.3l1.6-1.6 2.7 2.7 6.1-6.1L14 4.9z";
const cross =
  "M8 6.4l3.2-3.2 1.6 1.6L9.6 8l3.2 3.2-1.6 1.6L8 9.6l-3.2 3.2-1.6-1.6L6.4 8 3.2 4.8l1.6-1.6z";
const undo =
  "M6.5 2 2 6l4.5 4V7.3h2.7a2.3 2.3 0 0 1 0 4.6H6.5V14h2.7a4.4 4.4 0 0 0 0-8.8H6.5z";
const done =
  "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm-.9 9.4L4.3 8.1l1.2-1.2 1.6 1.6 3.4-3.4 1.2 1.2z";
const minus = "M3 6.9h10v2.2H3z";
const question =
  "M8 1.5a3.6 3.6 0 0 0-3.6 3.6h2a1.6 1.6 0 1 1 2.4 1.4c-.9.5-1.8 1.3-1.8 2.7v.3h2v-.3c0-.5.3-.7.9-1.1A3.6 3.6 0 0 0 8 1.5zM7 11.5h2V14H7z";

const kinds: Record<string, StatusKind> = {
  PENDING: { label: "검토 대기", tone: "neutral", icon: clock },
  NEEDS_MORE_INFO: { label: "보완 요청", tone: "warn", icon: pencil },
  APPROVED: { label: "승인", tone: "leaf", icon: check },
  REJECTED: { label: "반려", tone: "pepper", icon: cross },
  WITHDRAWN: { label: "철회", tone: "neutral", icon: undo },
  RESOLVED: { label: "처리 완료", tone: "leaf", icon: done },
  DISMISSED: { label: "기각", tone: "plain", icon: minus },
  // 아래는 관리자 화면에서만 쓴다. 같은 코드가 다른 뜻으로 겹치지 않게 앞에 종류를 붙인다.
  "job:QUEUED": { label: "실행 대기", tone: "neutral", icon: clock },
  "job:RUNNING": { label: "수집 중", tone: "neutral", icon: clock },
  "job:WAITING": { label: "재시도 대기", tone: "warn", icon: question },
  "job:SUCCEEDED": { label: "조회 범위 처리 완료", tone: "leaf", icon: done },
  "job:PARTIAL": {
    label: "일부 처리, 재개 필요",
    tone: "warn",
    icon: question,
  },
  "job:FAILED": { label: "실패", tone: "pepper", icon: cross },
  "job:CANCELLED": { label: "취소", tone: "plain", icon: minus },
  "origin:CURRENT": { label: "공개 중", tone: "leaf", icon: check },
  "origin:DISPUTED": { label: "상충, 검토 필요", tone: "warn", icon: question },
  "origin:UNAVAILABLE": {
    label: "공개 가능한 정보 없음",
    tone: "plain",
    icon: minus,
  },
  "visibility:PUBLIC": { label: "공개", tone: "leaf", icon: check },
  "visibility:PRIVATE": { label: "비공개", tone: "plain", icon: minus },
  "visibility:SUSPENDED": {
    label: "이용 조건에 따라 공개 중단",
    tone: "warn",
    icon: question,
  },
  "business:OPEN": { label: "영업 중", tone: "leaf", icon: check },
  "business:CLOSED": { label: "폐업", tone: "plain", icon: minus },
  "business:UNKNOWN": { label: "미확인", tone: "neutral", icon: minus },
  "match:PENDING": { label: "검토 대기", tone: "neutral", icon: clock },
  "match:MATCHED": { label: "기존 가게에 연결", tone: "leaf", icon: check },
  "match:DISTINCT": { label: "별도 가게로 확인", tone: "leaf", icon: check },
  "match:BLOCKED": { label: "확정할 수 없음", tone: "plain", icon: minus },
  "permission:ALLOWED": { label: "확인됨", tone: "leaf", icon: check },
  "permission:REQUIRED": {
    label: "허가 확인 필요",
    tone: "warn",
    icon: question,
  },
  "record:WITHDRAWN": { label: "철회됨", tone: "neutral", icon: undo },
  "event:DONE": { label: "처리 완료", tone: "leaf", icon: done },
  "event:RETRY": { label: "재시도 대기", tone: "warn", icon: question },
  "event:FAILED": { label: "실패", tone: "pepper", icon: cross },
};
const unknown: StatusKind = {
  label: "상태 확인 필요",
  tone: "warn",
  icon: question,
};

export function statusKind(code: string | undefined): StatusKind {
  return kinds[code ?? ""] ?? unknown;
}
export function statusLabel(code: string | undefined): string {
  return statusKind(code).label;
}
export const reportStatusCodes = [
  "PENDING",
  "NEEDS_MORE_INFO",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
];
export const informationReportStatusCodes = [
  "PENDING",
  "RESOLVED",
  "DISMISSED",
];
