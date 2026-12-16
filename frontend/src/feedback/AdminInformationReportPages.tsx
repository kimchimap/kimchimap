import { useState, useSyncExternalStore } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { PrivatePhoto } from "../report/PrivatePhoto";
import { InformationReportResolutionForm } from "./InformationReportResolutionForm";
import { categories, states, getReport, listReports } from "./api";
import { Skeleton } from "../ui/Skeleton";

export function AdminInformationReportsPage() {
  return (
    <main id="main-content">
      <h1>정보 오류 신고 관리</h1>
      <MemberGate admin>
        <ReportList />
      </MemberGate>
    </main>
  );
}
function ReportList() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [state, setState] = useState("PENDING");
  const query = useInfiniteQuery({
    queryKey: [
      "private",
      session.member?.id,
      "information-reports",
      true,
      state,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      listReports(true, state, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  return (
    <>
      <label htmlFor="issue-state">신고 상태</label>
      <select
        id="issue-state"
        value={state}
        onChange={(e) => setState(e.target.value)}
      >
        <option value="">전체</option>
        {Object.entries(states).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {query.isPending ? (
        <Skeleton shape="list" label="신고를 불러오고 있어요." />
      ) : query.isError ? (
        <p role="alert">신고 목록을 불러오지 못했어요.</p>
      ) : (
        <>
          {!items.length && <p>신고한 내용이 없어요.</p>}
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/admin/information-reports/${item.id}`}>
                  {item.restaurantName} · {categories[item.category ?? ""]}
                </Link>
                <p>{states[item.state ?? ""]}</p>
              </li>
            ))}
          </ul>
          {query.isFetchingNextPage && (
            <Skeleton shape="more" label="더 불러오고 있어요." />
          )}
          {query.hasNextPage && (
            <button
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              더 보기
            </button>
          )}
        </>
      )}
    </>
  );
}
export function AdminInformationReportDetailPage() {
  const { id = "" } = useParams();
  return (
    <main id="main-content">
      <h1>정보 오류 신고 처리</h1>
      <Link to="/admin/information-reports">신고 목록</Link>
      <MemberGate admin>
        <ReportDetail key={id} id={id} />
      </MemberGate>
    </main>
  );
}
function ReportDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "information-report", true, id],
    queryFn: ({ signal }) => getReport(true, id, signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="detail" label="신고를 불러오고 있어요." />;
  if (query.isError) return <p role="alert">신고를 확인하지 못했어요.</p>;
  const data = query.data;
  return (
    <>
      <h2>{data.restaurantName}</h2>
      {data.restaurantId && (
        <Link to={`/admin/restaurants/${data.restaurantId}`}>
          업소 정보·정정 이력
        </Link>
      )}
      <p>
        {categories[data.category ?? ""]} · {states[data.state ?? ""]}
      </p>
      <p className="report-description">{data.description}</p>
      {data.mediaIds?.map((media, index) => (
        <PrivatePhoto key={media} id={media} index={index} />
      ))}
      {data.resolutionReason && (
        <section>
          <h2>처리 결과</h2>
          <p>{data.resolutionReason}</p>
          <p>
            {data.resolvedAt
              ? new Date(data.resolvedAt).toLocaleString("ko-KR", {
                  timeZone: "Asia/Seoul",
                })
              : ""}
          </p>
        </section>
      )}
      {data.state === "PENDING" && (
        <InformationReportResolutionForm key={data.version} report={data} />
      )}
      <button onClick={() => void query.refetch()}>최신 내용 다시 확인</button>
    </>
  );
}
