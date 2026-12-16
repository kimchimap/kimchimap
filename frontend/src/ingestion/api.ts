import type { components } from "../api/generated";
import { authenticatedFetch } from "../auth/session";
export type Job = components["schemas"]["IngestionJobStatus"];
export type Source = components["schemas"]["IngestionSourceStatus"];
export type Run = components["schemas"]["IngestionRunRequest"];
export async function readAdmin<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  return (
    await authenticatedFetch(`/api/v1/admin/ingestion/${path}`, { signal })
  ).json();
}
export async function requestRun(
  id: string,
  body: Run,
  key: string,
): Promise<Job> {
  return (
    await authenticatedFetch(
      `/api/v1/admin/ingestion/sources/${encodeURIComponent(id)}/runs`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify(body),
      },
    )
  ).json();
}
export const modes: Record<string, string> = {
  INCREMENTAL: "증분 수집",
  FULL: "전체 대조",
};
// 끝난 작업만 마지막으로 바뀐 때를 끝난 때로 본다. 응답에 끝난 시각이 따로 없다.
export function jobEnd(job: Job): string | undefined {
  return ["SUCCEEDED", "PARTIAL", "FAILED", "CANCELLED"].includes(
    job.status ?? "",
  )
    ? job.updatedAt
    : undefined;
}
