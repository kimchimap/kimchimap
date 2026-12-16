import { ApiError } from "../api/client";
import type { components } from "../api/generated";
import { authenticatedFetch } from "../auth/session";
export type Submission = components["schemas"]["InformationReportSubmission"];
export type Resolution = components["schemas"]["InformationReportResolution"];
export type Detail = components["schemas"]["InformationReportView"];
export const categories: Record<string, string> = {
  ORIGIN_CHANGED: "원산지가 달라요",
  CLOSED: "폐업했어요",
  LOCATION: "위치·주소가 달라요",
  CONTACT: "전화번호가 달라요",
  OTHER: "다른 정보 오류",
};
export const states: Record<string, string> = {
  PENDING: "검토 대기",
  RESOLVED: "처리 완료",
  DISMISSED: "기각",
};
export function reportPath(admin = false, id?: string) {
  return `/api/v1/${admin ? "admin/" : ""}information-reports${id ? `/${encodeURIComponent(id)}` : ""}`;
}
export async function listReports(
  admin: boolean,
  state: string,
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<components["schemas"]["InformationReportPage"]> {
  const query = new URLSearchParams({ limit: "20" });
  if (state) query.set("state", state);
  if (cursor) query.set("cursor", cursor);
  return (
    await authenticatedFetch(`${reportPath(admin)}?${query}`, { signal })
  ).json();
}
export async function getReport(
  admin: boolean,
  id: string,
  signal: AbortSignal,
): Promise<Detail> {
  return (await authenticatedFetch(reportPath(admin, id), { signal })).json();
}
export async function submitReport(
  input: Submission,
  key: string,
): Promise<Detail> {
  return (
    await authenticatedFetch(reportPath(), {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(input),
    })
  ).json();
}
export async function resolveReport(
  id: string,
  input: Resolution,
): Promise<Detail> {
  return (
    await authenticatedFetch(`${reportPath(true, id)}/resolution`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
  ).json();
}

// 접수의 409는 같은 요청 키에 다른 내용을 보낼 때만 난다. 화면은 내용이 바뀌면
// 새 키를 쓰므로 따로 안내하지 않고 그 밖의 오류로 다룬다.
export function informationReportError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.status === 401)
      return "로그인이 만료됐어요. 다시 로그인해 주세요.";
    if (cause.status === 403) return "이 작업을 할 권한이 없어요.";
    if (cause.status === 400 || cause.status === 404)
      return "적은 내용과 내가 올린 사진인지 확인해 주세요.";
    if (cause.status === 429)
      return "요청이 몰리고 있어요. 잠시 후 다시 시도해 주세요.";
  }
  return "제대로 처리됐는지 확인하지 못했어요. 작성한 내용은 그대로 있으니 목록을 확인하거나 다시 시도해 주세요.";
}
