import type { components } from "../api/generated";
import { authenticatedFetch } from "../auth/session";

export type RankingPeriod = NonNullable<
  components["schemas"]["ReportRanking"]["period"]
>;
export type ReportRanking = components["schemas"]["ReportRanking"];

export async function getReportRanking(
  period: RankingPeriod,
  signal?: AbortSignal,
): Promise<ReportRanking> {
  const response = await authenticatedFetch(
    `/api/v1/rankings/reports?period=${period}`,
    signal ? { signal } : {},
  );
  return (await response.json()) as ReportRanking;
}
