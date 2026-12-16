import { MemberGate as Access } from "../auth/MemberGate";
import { useState, useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { getRestaurant } from "../api/client";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { PrivatePhoto } from "./PrivatePhoto";
import {
  classifications,
  getCatalogs,
  getReport,
  getReports,
  reportError,
  reportPath,
  sendReport,
  states,
  usages,
  type Report,
} from "./api";
import type { components } from "../api/generated";
import { Skeleton, SkeletonWord } from "../ui/Skeleton";

export function AdminReportsPage() {
  return (
    <main id="main-content">
      <h1>제보 검수</h1>
      <Access admin>
        <ReportList />
      </Access>
    </main>
  );
}
function ReportList() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [state, setState] = useState("PENDING");
  const query = useInfiniteQuery({
    queryKey: ["private", session.member?.id, "reports", true, state],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getReports(true, state, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  return (
    <>
      <label htmlFor="report-state">제보 상태</label>
      <select
        id="report-state"
        value={state}
        onChange={(e) => setState(e.target.value)}
      >
        <option value="">전체</option>
        {Object.entries(states).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
      {query.isPending ? (
        <Skeleton shape="list" label="제보를 불러오고 있어요." />
      ) : query.isError ? (
        <div role="alert">
          제보를 불러오지 못했어요.
          <button onClick={() => void query.refetch()}>다시 시도</button>
        </div>
      ) : (
        <>
          {!items.length && <p>제보한 내용이 없어요.</p>}
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/admin/reports/${item.id}`}>
                  {item.restaurantName} ·{" "}
                  {states[item.state ?? ""] ?? "상태 확인 필요"}
                </Link>
                <p>
                  {item.createdAt
                    ? new Date(item.createdAt).toLocaleString("ko-KR", {
                        timeZone: "Asia/Seoul",
                      })
                    : ""}
                </p>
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
export function AdminReportDetailPage() {
  const { id = "" } = useParams();
  return (
    <main id="main-content">
      <h1>제보 검수 상세</h1>
      <Link to="/admin/reports">제보 목록</Link>
      <Access admin>
        <ReportDetail key={id} id={id} />
      </Access>
    </main>
  );
}
function ReportDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "report", true, id],
    queryFn: ({ signal }) => getReport(true, id, signal),
    retry: false,
  });
  const catalogs = useQuery({
    queryKey: ["catalogs"],
    queryFn: ({ signal }) => getCatalogs(signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="detail" label="제보를 불러오고 있어요." />;
  if (query.isError || !query.data.submission)
    return (
      <div role="alert">
        제보를 확인하지 못했어요.
        <button onClick={() => void query.refetch()}>다시 시도</button>
      </div>
    );
  const report = query.data,
    submission = query.data.submission;
  const approvedAt = report.reviews?.find(
    (review) => review.decision === "APPROVED",
  )?.createdAt;
  return (
    <>
      <p>상태: {states[report.state ?? ""]}</p>
      {submission.newRestaurant && (
        <section aria-label="신규 업소 정보">
          <h2>{submission.newRestaurant.name}</h2>
          <p>{submission.newRestaurant.address}</p>
          <p>
            선택 위치: {submission.newRestaurant.latitude},{" "}
            {submission.newRestaurant.longitude}
          </p>
          <p>{submission.newRestaurant.phone}</p>
        </section>
      )}
      <h2>
        {submission.scopeName} · {usages[submission.usage]}
      </h2>
      <p>표시판 실제 확인일: {submission.observedOn}</p>
      <ul>
        {submission.claims.map((claim) => (
          <li key={claim.ingredientId}>
            {catalogs.isPending ? (
              <SkeletonWord label="식재료 이름을 불러오고 있어요." />
            ) : (
              (catalogs.data?.ingredients.find(
                (item) => item.id === claim.ingredientId,
              )?.name ?? "식재료 이름을 확인하지 못했어요")
            )}
            : {classifications[claim.classification]}
            <p>{claim.originalExpression}</p>
            <p>
              {claim.components
                .map((part) =>
                  part.countryCode
                    ? (catalogs.data?.countries.find(
                        (item) => item.code === part.countryCode,
                      )?.name ?? part.countryCode)
                    : "국가 미표기 수입산",
                )
                .join(" · ")}
            </p>
          </li>
        ))}
      </ul>
      {submission.mediaIds.map((mediaId, index) => (
        <PrivatePhoto key={mediaId} id={mediaId} index={index} />
      ))}
      <p>
        표시판 제보를 검수해 승인한 거예요. 실제 납품된 원산지를 검증한 건
        아니에요.
      </p>
      {report.state === "APPROVED" && (
        <p>
          인증 날짜 (국산김치맵 제보 승인):{" "}
          {approvedAt
            ? new Date(approvedAt).toLocaleDateString("ko-KR", {
                timeZone: "Asia/Seoul",
              })
            : "확인 중"}
        </p>
      )}
      {report.state === "APPROVED" && report.restaurantId && (
        <Link to={`/restaurants/${report.restaurantId}`}>등록된 가게 보기</Link>
      )}
      <h2>검토 이력</h2>
      {!report.reviews?.length && <p>아직 검토한 기록이 없어요.</p>}
      <ol>
        {report.reviews?.map((review, index) => (
          <li key={index}>
            {states[review.decision ?? ""]} · {review.reason}
            <p>
              {review.createdAt
                ? new Date(review.createdAt).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                  })
                : ""}
            </p>
          </li>
        ))}
      </ol>
      {report.state === "PENDING" && (
        <ReportAction key={`review-${report.version}`} report={report} />
      )}
      <button onClick={() => void query.refetch()}>최신 내용 다시 확인</button>
    </>
  );
}
function ReportAction({ report }: { report: Report }) {
  const client = useQueryClient();
  const [decision, setDecision] = useState("NEEDS_MORE_INFO");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState(report.submission?.scopeId ?? "");
  const [locationReviewed, setLocationReviewed] = useState(false);
  const [kimchiReviewed, setKimchiReviewed] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const restaurant = useQuery({
    queryKey: ["restaurant", report.submission?.restaurantId],
    queryFn: ({ signal }) =>
      getRestaurant(report.submission!.restaurantId!, signal),
    enabled: !!report.submission?.restaurantId,
    retry: false,
  });
  async function submit() {
    if (busy || !report.id || report.version === undefined) return;
    setBusy(true);
    setError("");
    try {
      const body: components["schemas"]["ReportReviewRequest"] = {
        expectedVersion: report.version,
        decision,
        reason,
        locationReviewed,
        kimchiReviewed,
        privacyReviewedMediaIds: decision === "APPROVED" ? photos : [],
        ...(decision === "APPROVED" && scope ? { approvedScopeId: scope } : {}),
      };
      await sendReport(`${reportPath(true, report.id)}/reviews`, "POST", body);
      await client.invalidateQueries({ queryKey: ["private"] });
      await client.invalidateQueries({ queryKey: ["restaurant"] });
      await client.invalidateQueries({ queryKey: ["restaurant-search"] });
    } catch (cause) {
      setError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="report-form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset disabled={busy}>
        <legend>검수 결정</legend>
        <label htmlFor="review-decision">검수 결과</label>
        <select
          id="review-decision"
          value={decision}
          onChange={(e) => setDecision(e.target.value)}
        >
          {["NEEDS_MORE_INFO", "APPROVED", "REJECTED"].map((code) => (
            <option key={code} value={code}>
              {states[code]}
            </option>
          ))}
        </select>
        {decision === "APPROVED" && (
          <>
            <label>
              <input
                type="checkbox"
                checked={kimchiReviewed}
                onChange={(e) => setKimchiReviewed(e.target.checked)}
              />
              표시판의 원산지가 해당 김치 품목·용도에 적용됨을 확인했어요.
            </label>
            {report.submission?.newRestaurant && (
              <label>
                <input
                  type="checkbox"
                  checked={locationReviewed}
                  onChange={(e) => setLocationReviewed(e.target.checked)}
                />
                위치·주소·김치 표시판이 같은 가게인지 확인했어요.
              </label>
            )}
            <label htmlFor="review-scope">공개 반영할 메뉴·용도</label>
            <select
              id="review-scope"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              {!report.submission?.scopeId && (
                <option value="">새 품목으로 생성</option>
              )}
              {restaurant.data?.scopes
                ?.filter((item) => item.usage === report.submission?.usage)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {usages[item.usage ?? ""]}
                  </option>
                ))}
            </select>
            {restaurant.isError && (
              <p role="alert">
                기존 품목을 불러오지 못했어요. 승인 전에 다시 확인해 주세요.
              </p>
            )}
            <p>
              이름이 비슷하다는 이유만으로 다른 품목을 합치지 마세요. 사진
              공개는 선택 사항이에요.
            </p>
            {report.submission?.mediaIds.map((id, index) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={photos.includes(id)}
                  onChange={(e) =>
                    setPhotos(
                      e.target.checked
                        ? [...photos, id]
                        : photos.filter((item) => item !== id),
                    )
                  }
                />
                사진 {index + 1}의 개인정보를 확인했으며 정제본 공개가 가능해요.
              </label>
            ))}
          </>
        )}
        <label htmlFor="review-reason">검수 사유</label>
        <textarea
          id="review-reason"
          required
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <button
          type="submit"
          disabled={
            decision === "APPROVED" &&
            (!kimchiReviewed ||
              (report.submission?.newRestaurant
                ? !locationReviewed
                : !restaurant.isSuccess))
          }
        >
          {busy ? "처리 중…" : "검수 결과 반영"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
