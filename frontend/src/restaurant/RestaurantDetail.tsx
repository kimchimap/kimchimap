import { useSyncExternalStore } from "react";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { ApiError, getRestaurant } from "../api/client";
import type { components } from "../api/generated";
import { LikeToggle } from "../like/LikeToggle";
import { RestaurantContact } from "./RestaurantContact";
import { usages, classifications } from "../report/api";
import { evidenceNames } from "../origin/evidence";
import { OriginBoard } from "../origin/OriginBoard";
import { Skeleton } from "../ui/Skeleton";
const statuses: Record<string, string> = {
  CURRENT: "현재 공개 정보",
  DISPUTED: "상충 정보, 검토 필요",
  UNAVAILABLE: "현재 유효한 정보 없음",
  EXPIRED: "유효기간 만료",
};
const freshness: Record<string, string> = {
  RECENT: "최근 확인",
  STALE: "오래된 확인 정보",
  UNKNOWN: "확인일 미상",
  EXPIRED: "유효기간 만료",
};
function date(value?: string, precision?: string) {
  if (!value) return "정보 없음";
  if (precision === "DATE")
    return new Date(value).toLocaleDateString("ko-KR", {
      timeZone: "Asia/Seoul",
    });
  return new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}
function reference(value?: string) {
  if (!value) return undefined;
  if (/^\/api\/v1\/media\/[0-9a-f-]{36}\/public$/i.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}
function OriginClaim({
  claim,
  selected,
}: {
  claim: components["schemas"]["Claim"];
  selected: boolean;
}) {
  const proof = reference(claim.publicReference);
  return (
    <div className="origin-claim">
      <p>
        {selected
          ? "현재 대표 근거"
          : "공개 이력 (현재 대표 근거로 선정되지 않음)"}
      </p>
      <strong>{classifications[claim.classification ?? ""] ?? "미확인"}</strong>
      <p>
        {claim.components
          ?.map(
            (component) =>
              `${component.countryName ?? (component.kind === "IMPORTED_UNSPECIFIED" ? "국가 미표기 수입산" : "미확인")}${component.ratio != null ? ` ${Number((component.ratio * 100).toFixed(4))}%` : ""}`,
          )
          .join(", ")}
      </p>
      <blockquote>{claim.originalExpression || "원문 표현 없음"}</blockquote>
      <p>
        {evidenceNames[claim.evidenceKind ?? ""] ?? "근거 종류 미확인"} (출처:{" "}
        {claim.sourceName ?? "미상"})
      </p>
      {claim.publicSummary && <p>{claim.publicSummary}</p>}
      <dl className="evidence-dates">
        <dt>원산지 실제 관찰일</dt>
        <dd>{date(claim.observedAt, claim.observedPrecision)}</dd>
        <dt>원문 갱신일</dt>
        <dd>{date(claim.sourceUpdatedAt, claim.sourceUpdatedPrecision)}</dd>
        <dt>최초 수집일</dt>
        <dd>{date(claim.collectedAt)}</dd>
        <dt>마지막 수집 성공일</dt>
        <dd>{date(claim.lastFetchSucceededAt)}</dd>
        {claim.approvedAt && (
          <>
            <dt>인증 날짜 (국산김치맵 제보 승인)</dt>
            <dd>{date(claim.approvedAt, "DATE")}</dd>
          </>
        )}
        <dt>관리자 검토일</dt>
        <dd>{date(claim.reviewedAt)}</dd>
        <dt>유효기간</dt>
        <dd>
          {claim.validUntil ? date(claim.validUntil) : "명시된 종료일 없음"}
        </dd>
      </dl>
      <p className="data-badge">
        {freshness[claim.freshness ?? ""] ?? "최신성 별도 확인 필요"}
      </p>
      {proof && (
        <a href={proof} target="_blank" rel="noopener noreferrer">
          공개 근거 확인 (새 창)
        </a>
      )}
    </div>
  );
}
export function RestaurantDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["restaurant", id],
    queryFn: ({ signal }) => getRestaurant(id, signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="detail" label="가게 정보를 불러오고 있어요." />;
  if (query.isError)
    return (
      <div role="alert">
        <p>
          {query.error instanceof ApiError && query.error.status === 404
            ? "공개된 가게 정보를 찾을 수 없어요."
            : "가게 정보를 불러오지 못했어요."}
        </p>
        <button onClick={() => void query.refetch()}>상세 다시 시도</button>
      </div>
    );
  const data = query.data;
  return (
    <article className="restaurant-detail">
      <div className="detail-heading">
        <h1>{data.name}</h1>
        <LikeToggle restaurantId={id} />
      </div>
      <p>{data.address}</p>
      <p>
        {data.businessStatus === "OPEN"
          ? "자료에는 영업 중으로 나와요."
          : data.businessStatus === "CLOSED"
            ? "자료에는 폐업으로 나와요."
            : "영업 여부를 확인하지 못했어요."}{" "}
        방문 전에 가게에 확인해 보세요.
      </p>
      {data.scopes?.map(
        (scope) =>
          !!scope.origins?.length && (
            <OriginBoard
              key={scope.id}
              name={scope.name ?? "품목 이름 없음"}
              usage={usages[scope.usage ?? ""] ?? "용도 미확인"}
              origins={scope.origins}
            />
          ),
      )}
      <div className="activity-links">
        <Link
          to={`/information-reports/new?restaurantId=${encodeURIComponent(id)}`}
        >
          정보 오류 신고하기
        </Link>
        <Link to={`/reports/new?restaurantId=${encodeURIComponent(id)}`}>
          원산지 제보하기
        </Link>
      </div>
      <RestaurantContact contact={data.contact ?? null} />
      {data.placeUrl?.startsWith("https://place.map.kakao.com/") && (
        <a href={data.placeUrl} target="_blank" rel="noreferrer">
          카카오맵에서 이 가게 보기
        </a>
      )}
      {session.member?.role === "ADMIN" && (
        <>
          <Link to={`/admin/restaurants/${encodeURIComponent(id)}`}>
            가게 정보와 정정 이력 보기
          </Link>
          <Link
            to={`/admin/designations?restaurantId=${encodeURIComponent(id)}`}
          >
            지정 정보 관리
          </Link>
        </>
      )}
      <section>
        <h2>메뉴·용도별 원산지</h2>
        {!data.scopes?.length && (
          <p className="empty-message">
            아직 원산지 정보가 없어요. 그렇다고 수입산이라는 뜻은 아니에요.
          </p>
        )}
        {data.scopes?.map((scope) => (
          <section className="origin-scope" key={scope.id}>
            <h3>
              {scope.name}{" "}
              <small>{usages[scope.usage ?? ""] ?? "용도 미확인"}</small>
            </h3>
            <p>이 품목에만 해당하는 정보예요. 다른 메뉴는 다를 수 있어요.</p>
            {!scope.origins?.length && (
              <p>이 품목은 아직 원산지 정보가 없어요.</p>
            )}
            {scope.origins?.map((origin) => (
              <section key={origin.ingredientId}>
                <h4>
                  {origin.ingredientName}{" "}
                  <small>{statuses[origin.status ?? ""] ?? "확인 필요"}</small>
                </h4>
                {origin.status === "DISPUTED" && (
                  <p role="note">
                    원산지 기록이 서로 달라서 국내산 검색 결과에서 뺐어요.
                  </p>
                )}
                {origin.claims?.map((claim) => (
                  <OriginClaim
                    key={claim.id}
                    claim={claim}
                    selected={origin.selectedRecordId === claim.id}
                  />
                ))}
              </section>
            ))}
          </section>
        ))}
      </section>
      <section>
        <h2>인증·지정 이력</h2>
        {!data.designations?.length && (
          <p>공개할 수 있는 지정 정보가 없어요.</p>
        )}
        {data.designations?.map((designation) => (
          <section className="origin-scope" key={designation.id}>
            <h3>{designation.schemeName}</h3>
            <p>출처: {designation.sourceName}</p>
            <p>적용 품목: {designation.applicableItems}</p>
            <blockquote>{designation.criteriaOriginal}</blockquote>
            <dl className="evidence-dates">
              <dt>인증 날짜 (자율표시제 지정일)</dt>
              <dd>{designation.designatedOn ?? "지정일 미제공"}</dd>
              <dt>만료일</dt>
              <dd>{designation.expiresOn ?? "미상"}</dd>
              <dt>취소일</dt>
              <dd>{designation.cancelledOn ?? "없음"}</dd>
            </dl>
            <p>모든 부재료가 국내산인지 확인한 지정은 아니에요.</p>
          </section>
        ))}
      </section>
      <p>{data.informationNotice}</p>
      <Link to="/about/data">정보의 출처와 확인 수준 알아보기</Link>
    </article>
  );
}
export function RestaurantDetailPage() {
  const { id = "" } = useParams();
  return (
    <main id="main-content">
      <Link to="/">지도와 목록으로</Link>
      <RestaurantDetail id={id} />
    </main>
  );
}
