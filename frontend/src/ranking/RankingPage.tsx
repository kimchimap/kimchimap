import "./ranking.css";
import { useSyncExternalStore, type CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { Avatar } from "../profile/Avatar";
import { Skeleton } from "../ui/Skeleton";
import { StatePanel } from "../ui/StatePanel";
import { getReportRanking, type RankingPeriod } from "./api";

const periods: { key: RankingPeriod; label: string; counts: string }[] = [
  { key: "ALL", label: "전체", counts: "지금까지 승인된 제보를 모두 세요." },
  {
    key: "MONTHLY",
    label: "월간",
    counts: "이번 달 1일부터 승인된 제보를 세요.",
  },
  {
    key: "WEEKLY",
    label: "주간",
    counts: "이번 주 월요일부터 승인된 제보를 세요.",
  },
  { key: "DAILY", label: "일간", counts: "오늘 승인된 제보를 세요." },
];

export function RankingPage() {
  const [parameters, setParameters] = useSearchParams();
  const wanted = parameters.get("period")?.toUpperCase();
  const index = Math.max(
    0,
    periods.findIndex((period) => period.key === wanted),
  );
  const period = periods[index]!;
  return (
    <main id="main-content" className="ranking">
      <h1>제보 랭킹</h1>
      <p className="ranking-counts">{period.counts}</p>
      <div
        className="segments"
        role="group"
        aria-label="랭킹 기간"
        style={
          { "--selected": index, "--count": periods.length } as CSSProperties
        }
      >
        {periods.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === period.key}
            onClick={() =>
              setParameters(
                item.key === "ALL" ? {} : { period: item.key.toLowerCase() },
                { replace: true },
              )
            }
          >
            {item.label}
          </button>
        ))}
      </div>
      <MemberGate signedOutTitle="로그인한 뒤 랭킹을 볼 수 있어요">
        <Ranking period={period.key} />
      </MemberGate>
    </main>
  );
}

function Row({
  rank,
  nickname,
  avatarMediaId,
  reports,
  me = false,
}: {
  rank?: number | undefined;
  nickname?: string | undefined;
  avatarMediaId?: string | undefined;
  reports?: number | undefined;
  me?: boolean;
}) {
  return (
    <>
      <span className="ranking-rank">
        <span className="sr-only">순위 </span>
        {rank ?? "-"}
      </span>
      <Avatar mediaId={avatarMediaId} size={36} />
      <strong>
        {nickname}
        {me && <span className="sr-only"> (나)</span>}
      </strong>
      <span className="ranking-reports">
        {(reports ?? 0).toLocaleString("ko-KR")}건
      </span>
    </>
  );
}

function Ranking({ period }: { period: RankingPeriod }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "report-ranking", period],
    queryFn: ({ signal }) => getReportRanking(period, signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="list" label="랭킹을 불러오고 있어요." />;
  if (query.isError)
    return (
      <StatePanel role="alert" title="랭킹을 불러오지 못했어요.">
        <button type="button" onClick={() => void query.refetch()}>
          다시 시도
        </button>
      </StatePanel>
    );
  const entries = query.data.entries ?? [];
  const mine = query.data.mine;
  if (!entries.length)
    return (
      <StatePanel
        title="이 기간에 승인된 제보가 아직 없어요."
        description="국산 김치를 쓰는 가게를 제보하고 승인되면 여기에 닉네임이 올라요."
      >
        <Link className="primary-button" to="/">
          지도에서 가게 찾기
        </Link>
      </StatePanel>
    );
  return (
    <>
      {mine && (
        <section className="ranking-mine">
          <h2>내 순위</h2>
          {mine.rank == null ? (
            <p>아직 승인된 제보가 없어요. 제보가 승인되면 순위가 보여요.</p>
          ) : (
            <div className="ranking-row is-me">
              <Row
                rank={mine.rank}
                nickname={session.member?.nickname}
                avatarMediaId={session.member?.avatarMediaId}
                reports={mine.reports}
              />
            </div>
          )}
        </section>
      )}
      <section>
        <h2>순위</h2>
        <ol className="ranking-list">
          {entries.map((entry) => (
            <li
              key={`${entry.rank}-${entry.nickname}`}
              className={entry.me ? "ranking-row is-me" : "ranking-row"}
            >
              <Row {...entry} />
            </li>
          ))}
        </ol>
        <p className="field-help">
          50위까지 보여 줘요. 제보 건수가 같으면 순위도 같아요.
        </p>
      </section>
    </>
  );
}
