import { useSyncExternalStore } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import {
  AdminPage,
  AdminSplit,
  AdminState,
  LoadFailure,
  MoreRows,
} from "../admin/AdminPage";
import { Facts, HistoryLine } from "../admin/fields";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { PrivatePhoto } from "../report/PrivatePhoto";
import { formatDay } from "../ui/dates";
import { SelectField } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { informationReportStatusCodes, statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import { categories, getReport, listReports } from "./api";
import { InformationReportResolutionForm } from "./InformationReportResolutionForm";

const countNames: Record<string, string> = {
  "": "전체 신고",
  PENDING: "검토 대기",
  RESOLVED: "처리한 신고",
  DISMISSED: "기각한 신고",
};

export function AdminInformationReportsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="오류 신고"
      back={
        id
          ? {
              to: `/admin/information-reports${params.size ? `?${params}` : ""}`,
              label: "신고 목록으로 돌아가기",
            }
          : undefined
      }
    >
      <Reports />
    </AdminPage>
  );
}

function Reports() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const state = params.get("state") ?? "PENDING";
  const search = state === "PENDING" ? "" : `?state=${state}`;
  return (
    <AdminSplit
      selected={!!id}
      list={
        <ReportList
          state={state}
          search={search}
          selected={id}
          onState={(next) =>
            setParams(next === "PENDING" ? {} : { state: next })
          }
        />
      }
      detail={
        id ? (
          <ReportDetail key={id} id={id} />
        ) : (
          <AdminState
            title="고른 신고가 없어요."
            description="왼쪽 목록에서 신고를 고르면 여기에 내용이 보여요."
          />
        )
      }
    />
  );
}

function ReportList({
  state,
  search,
  selected,
  onState,
}: {
  state: string;
  search: string;
  selected: string | undefined;
  onState: (state: string) => void;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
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
  const total = query.data?.pages.at(-1)?.totalCount ?? items.length;
  return (
    <>
      <div className="admin-form">
        <SelectField
          id="issue-state"
          label="상태"
          value={state}
          onChange={(event) => onState(event.target.value)}
        >
          <option value="">전체</option>
          {informationReportStatusCodes.map((code) => (
            <option key={code} value={code}>
              {statusLabel(code)}
            </option>
          ))}
        </SelectField>
      </div>
      {query.isPending ? (
        <Skeleton shape="list" label="신고를 불러오고 있어요." />
      ) : !query.data ? (
        <LoadFailure
          title="오류 신고 목록을 불러오지 못했어요."
          onRetry={() => void query.refetch()}
        />
      ) : !items.length ? (
        <AdminState
          title={
            state === "PENDING"
              ? "검토할 오류 신고가 없어요."
              : "이 상태의 오류 신고가 없어요."
          }
          description="다른 상태의 신고를 보려면 위에서 상태를 바꿔 주세요."
        />
      ) : (
        <>
          <div className="admin-count-line">
            <p>
              {countNames[state] ?? "신고"} {total}건
              {total > items.length && ` 가운데 ${items.length}건`}
            </p>
          </div>
          <ul className="record-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/admin/information-reports/${item.id}${search}`}
                  aria-current={item.id === selected ? "true" : undefined}
                >
                  <span className="record-title">{item.restaurantName}</span>
                  <StatusBadge code={item.state} />
                  <span className="record-meta">
                    {categories[item.category ?? ""] ?? "다른 정보 오류"}
                  </span>
                  <span className="record-meta">
                    신고한 날 {formatDay(item.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <MoreRows query={query} failure="신고를 더 불러오지 못했어요." />
        </>
      )}
    </>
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
  const data = query.data;
  if (!data)
    return (
      <LoadFailure
        title="신고 내용을 불러오지 못했어요."
        onRetry={() => void query.refetch()}
      />
    );
  return (
    <>
      <div className="title-row">
        <h2>{data.restaurantName}</h2>
        <StatusBadge code={data.state} />
      </div>
      <Facts
        rows={[
          ["유형", categories[data.category ?? ""] ?? "다른 정보 오류"],
          ["신고한 날", formatDay(data.createdAt)],
        ]}
      />
      <section className="admin-section">
        <h2>신고 내용</h2>
        <p className="report-description">{data.description}</p>
        {!!data.mediaIds?.length && (
          <>
            <h3>함께 올린 사진</h3>
            <div className="photo-grid">
              {data.mediaIds.map((media, index) => (
                <PrivatePhoto
                  key={media}
                  id={media}
                  index={index}
                  alt={`신고에 함께 올린 사진 ${index + 1}`}
                />
              ))}
            </div>
          </>
        )}
        {data.restaurantId && (
          <div className="admin-links">
            <Link to={`/admin/restaurants/${data.restaurantId}`}>
              가게 정보와 정정 이력 보기
            </Link>
            <Link
              to={`/admin/origins?status=&name=${encodeURIComponent(data.restaurantName ?? "")}`}
            >
              원산지 정정으로 가기
            </Link>
          </div>
        )}
      </section>
      {data.state === "PENDING" ? (
        <InformationReportResolutionForm
          key={data.version}
          report={data}
          onReload={() => void query.refetch()}
        />
      ) : (
        <section className="admin-section">
          <h2>처리 결과</h2>
          <ol className="history-list">
            <HistoryLine
              when={data.resolvedAt}
              badge={<StatusBadge code={data.state} />}
            >
              <p>{data.resolutionReason}</p>
            </HistoryLine>
          </ol>
          <div className="admin-links">
            <button type="button" onClick={() => void query.refetch()}>
              최신 내용 다시 확인
            </button>
          </div>
        </section>
      )}
    </>
  );
}
