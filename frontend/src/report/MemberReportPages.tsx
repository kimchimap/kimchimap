import { useState, useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import { ApiError } from "../api/client";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { IngredientIcon } from "../origin/IngredientIcon";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatDay, formatDayTime, formatPlainDay } from "../ui/dates";
import { TextAreaField } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { Skeleton, SkeletonWord } from "../ui/Skeleton";
import { StatePanel } from "../ui/StatePanel";
import { reportStatusCodes, statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import { Toast } from "../ui/Toast";
import { PrivatePhoto } from "./PrivatePhoto";
import { ReportForm } from "./ReportForm";
import {
  getCatalogs,
  getReport,
  getReports,
  reportError,
  reportPath,
  sendReport,
  usages,
  type Claim,
  type Report,
} from "./api";
import { classificationLabels } from "./labels";
import { placeUrl, readPlace } from "./place";

export function NewReportPage() {
  const [params] = useSearchParams();
  const restaurantId = params.get("restaurantId");
  const place = readPlace(params);
  return (
    <main id="main-content">
      <h1>원산지 제보</h1>
      <MemberGate>
        {restaurantId ? (
          <ReportForm restaurantId={restaurantId} />
        ) : place ? (
          <ReportForm place={place} />
        ) : (
          <StatePanel
            title="제보할 가게를 먼저 골라 주세요"
            description="지도 화면에서 가게 이름을 검색해 고른 뒤 이 가게 제보하기를 누르면 돼요."
          >
            <Link className="primary-button" to="/">
              지도로 가기
            </Link>
          </StatePanel>
        )}
      </MemberGate>
    </main>
  );
}

export function MemberReportsPage() {
  return (
    <main id="main-content">
      <h1>내 제보</h1>
      <MemberGate>
        <ReportList />
      </MemberGate>
    </main>
  );
}

function ReportList() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [state, setState] = useState("");
  const query = useInfiniteQuery({
    queryKey: ["private", session.member?.id, "reports", false, state],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getReports(false, state, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  return (
    <>
      <div className="list-filter">
        <label htmlFor="report-state">제보 상태</label>
        <select
          id="report-state"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">전체</option>
          {reportStatusCodes.map((code) => (
            <option key={code} value={code}>
              {statusLabel(code)}
            </option>
          ))}
        </select>
      </div>
      {query.isPending ? (
        <Skeleton shape="list" label="제보를 불러오고 있어요." />
      ) : query.isError ? (
        <StatePanel
          role="alert"
          title="제보를 불러오지 못했어요"
          description="잠시 후 다시 시도해 주세요."
        >
          <button type="button" onClick={() => void query.refetch()}>
            다시 시도
          </button>
        </StatePanel>
      ) : !items.length && state ? (
        <StatePanel
          title={`‘${statusLabel(state)}’ 상태인 제보가 없어요`}
          description="다른 상태를 고르거나 전체를 봐 주세요."
        >
          <button type="button" onClick={() => setState("")}>
            전체 보기
          </button>
        </StatePanel>
      ) : !items.length ? (
        <StatePanel
          title="제보한 내용이 없어요"
          description="가게에서 원산지 표시판을 봤다면 사진과 함께 알려 주세요."
        >
          <Link className="primary-button" to="/">
            지도에서 제보 시작하기
          </Link>
        </StatePanel>
      ) : (
        <>
          <ul className="record-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/reports/${item.id}`}>
                  <span className="record-title">{item.restaurantName}</span>
                  <StatusBadge code={item.state} />
                  {item.createdAt && (
                    <span className="record-meta">
                      제보한 날 {formatDay(item.createdAt)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {query.isFetchingNextPage && (
            <Skeleton shape="more" label="더 불러오고 있어요." />
          )}
          {query.hasNextPage && (
            <button
              type="button"
              className="more-button"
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

const stateNotes: Record<
  string,
  { tone: "info" | "warn" | "error"; text: string }
> = {
  PENDING: {
    tone: "info",
    text: "관리자가 표시판 사진과 내용을 확인하고 있어요. 결과가 나오기 전에는 고치거나 철회할 수 있어요.",
  },
  NEEDS_MORE_INFO: {
    tone: "warn",
    text: "보완해 달라는 요청이 있어요. 아래 검토 이력의 까닭을 보고 제보를 고쳐 주세요.",
  },
  APPROVED: {
    tone: "info",
    text: "표시판 제보를 검수해 승인한 거예요. 실제 납품된 원산지를 검증한 건 아니에요.",
  },
  REJECTED: {
    tone: "error",
    text: "반려된 제보예요. 까닭은 아래 검토 이력에 있어요.",
  },
  WITHDRAWN: {
    tone: "info",
    text: "내가 철회한 제보예요. 더 고칠 수 없어요.",
  },
};

export function MemberReportDetailPage() {
  const { id = "" } = useParams();
  return (
    <main id="main-content">
      <Link className="back-link" to="/reports">
        제보 목록으로 돌아가기
      </Link>
      <ReportDetail key={id} id={id} />
    </main>
  );
}

function ReportDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState("");
  const query = useQuery({
    queryKey: ["private", session.member?.id, "report", false, id],
    queryFn: ({ signal }) => getReport(false, id, signal),
    enabled: session.status === "authenticated",
    retry: false,
  });
  const report = query.data?.submission ? query.data : undefined;
  return (
    <>
      <div className="title-row">
        <h1>제보 상세</h1>
        {report && <StatusBadge code={report.state} />}
      </div>
      <MemberGate>
        {query.isPending ? (
          <Skeleton shape="detail" label="제보를 불러오고 있어요." />
        ) : !report ? (
          <StatePanel
            role="alert"
            title="제보를 확인하지 못했어요"
            description="잠시 후 다시 시도해 주세요."
          >
            <button type="button" onClick={() => void query.refetch()}>
              다시 시도
            </button>
          </StatePanel>
        ) : (
          <ReportBody
            report={report}
            editing={editing}
            onEditing={setEditing}
            onDone={(message) => {
              setEditing(false);
              setToast(message);
            }}
            onRefresh={() => {
              setEditing(false);
              void query.refetch();
            }}
          />
        )}
      </MemberGate>
      {toast && <Toast message={toast} onClose={() => setToast("")} />}
    </>
  );
}

function ReportBody({
  report,
  editing,
  onEditing,
  onDone,
  onRefresh,
}: {
  report: Report;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onDone: (message: string) => void;
  onRefresh: () => void;
}) {
  const submission = report.submission!;
  const place = submission.newRestaurant;
  const note = stateNotes[report.state ?? ""];
  const approved = report.state === "APPROVED";
  const approvedAt = report.reviews?.find(
    (review) => review.decision === "APPROVED",
  )?.createdAt;
  const editable = ["PENDING", "NEEDS_MORE_INFO"].includes(report.state ?? "");
  const name = report.restaurantName ?? place?.name;
  const address = report.restaurantAddress ?? place?.address;
  return (
    <>
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      <section className="detail-block">
        <h2>{name ?? "가게 이름을 확인하지 못했어요"}</h2>
        <dl className="facts">
          {address && (
            <>
              <dt>주소</dt>
              <dd>{address}</dd>
            </>
          )}
          {place?.placeId ? (
            <>
              <dt>고른 방법</dt>
              <dd>
                카카오 장소 검색{" "}
                <a
                  href={placeUrl(place.placeId)}
                  target="_blank"
                  rel="noreferrer"
                >
                  카카오맵에서 보기
                </a>
              </dd>
            </>
          ) : (
            place?.latitude !== undefined &&
            place.longitude !== undefined && (
              <>
                <dt>고른 위치</dt>
                <dd>
                  위도 {place.latitude.toFixed(5)}, 경도{" "}
                  {place.longitude.toFixed(5)}
                </dd>
              </>
            )
          )}
          {place?.phone && (
            <>
              <dt>전화번호</dt>
              <dd>{place.phone}</dd>
            </>
          )}
          {approved && (
            <>
              <dt>승인한 날</dt>
              <dd>
                {approvedAt ? (
                  formatDay(approvedAt)
                ) : (
                  <SkeletonWord label="승인한 날을 확인하고 있어요." />
                )}
              </dd>
            </>
          )}
        </dl>
        {approved && report.restaurantId && (
          <Link to={`/restaurants/${report.restaurantId}`}>
            등록된 가게 보기
          </Link>
        )}
      </section>
      <section className="detail-block">
        <h2>
          {submission.scopeName} <small>{usages[submission.usage]}</small>
        </h2>
        <dl className="facts">
          <dt>표시판을 확인한 날</dt>
          <dd>{formatPlainDay(submission.observedOn)}</dd>
          {report.createdAt && (
            <>
              <dt>제보한 날</dt>
              <dd>{formatDayTime(report.createdAt)}</dd>
            </>
          )}
        </dl>
        <ul className="claim-cards">
          {submission.claims.map((claim) => (
            <ClaimCard key={claim.ingredientId} claim={claim} />
          ))}
        </ul>
      </section>
      <section className="detail-block">
        <h2>원산지 표시판 사진</h2>
        <div className="photo-grid">
          {submission.mediaIds.map((mediaId, index) => (
            <PrivatePhoto key={mediaId} id={mediaId} index={index} />
          ))}
        </div>
      </section>
      <section className="detail-block">
        <h2>검토 이력</h2>
        {report.reviews?.length ? (
          <ol className="review-history">
            {report.reviews.map((review, index) => (
              <li key={index}>
                <p>
                  <StatusBadge code={review.decision} />
                  {review.createdAt && (
                    <time dateTime={review.createdAt}>
                      {formatDayTime(review.createdAt)}
                    </time>
                  )}
                </p>
                {review.reason && <p>{review.reason}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p className="empty-message">아직 검토한 기록이 없어요.</p>
        )}
      </section>
      {editable && (
        <>
          {place && !place.placeId ? (
            <p className="field-help">
              지도에서 위치만 골라 접수한 예전 제보는 고칠 수 없어요. 철회한 뒤
              가게를 검색해 다시 제보해 주세요.
            </p>
          ) : (
            <>
              <button
                type="button"
                className="wide-button"
                aria-expanded={editing}
                onClick={() => onEditing(!editing)}
              >
                {editing ? "고치기 그만두기" : "제보 고치기"}
              </button>
              {editing && (
                <ReportForm
                  key={report.version}
                  {...(submission.restaurantId
                    ? { restaurantId: submission.restaurantId }
                    : {})}
                  existing={report}
                  onSaved={() => onDone("제보를 고쳤어요.")}
                />
              )}
            </>
          )}
          <WithdrawForm
            key={`withdraw-${report.version}`}
            report={report}
            onDone={() => onDone("제보를 철회했어요.")}
          />
        </>
      )}
      <button type="button" className="text-button" onClick={onRefresh}>
        최신 내용 다시 확인
      </button>
    </>
  );
}

function ClaimCard({ claim }: { claim: Claim }) {
  const catalogs = useQuery({
    queryKey: ["catalogs"],
    queryFn: ({ signal }) => getCatalogs(signal),
    retry: false,
  });
  const countries =
    claim.classification === "IMPORTED_SPECIFIED" ||
    claim.classification === "MIXED"
      ? claim.components.map((part) =>
          part.countryCode
            ? (catalogs.data?.countries.find(
                (item) => item.code === part.countryCode,
              )?.name ?? part.countryCode)
            : "국가 미표기 수입산",
        )
      : [];
  return (
    <li
      className={
        claim.classification === "DOMESTIC"
          ? "claim-card is-domestic"
          : "claim-card"
      }
    >
      <div className="claim-heading">
        <IngredientIcon id={claim.ingredientId} />
        <p>
          <span>
            {catalogs.isPending ? (
              <SkeletonWord label="식재료 이름을 불러오고 있어요." />
            ) : (
              (catalogs.data?.ingredients.find(
                (item) => item.id === claim.ingredientId,
              )?.name ?? "식재료 이름을 확인하지 못했어요")
            )}
          </span>
          <b>
            {classificationLabels[claim.classification] ??
              "원산지 구분을 확인하지 못했어요"}
          </b>
        </p>
      </div>
      <dl>
        {countries.length > 0 && (
          <div className="claim-countries">
            <dt>표시된 국가</dt>
            <dd>{countries.join(", ")}</dd>
          </div>
        )}
        <div>
          <dt>표시판 원문</dt>
          <dd>{claim.originalExpression}</dd>
        </div>
      </dl>
    </li>
  );
}

function WithdrawForm({
  report,
  onDone,
}: {
  report: Report;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const missing = checked && !reason.trim();
  async function withdraw() {
    setAsking(false);
    if (busy || !report.id || report.version === undefined) return;
    setBusy(true);
    setError("");
    try {
      await sendReport(`${reportPath(false, report.id)}/withdraw`, "POST", {
        expectedVersion: report.version,
        reason,
      });
      await client.invalidateQueries({ queryKey: ["private"] });
      onDone();
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 409
          ? "그사이 내용이 바뀌었어요. 아래 최신 내용 다시 확인을 누른 뒤 다시 철회해 주세요."
          : reportError(cause),
      );
      setBusy(false);
    }
  }
  return (
    <form
      className="report-form withdraw-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        setChecked(true);
        if (reason.trim()) setAsking(true);
        else document.getElementById("withdraw-reason")?.focus();
      }}
    >
      <h2>제보 철회</h2>
      <TextAreaField
        id="withdraw-reason"
        label="철회 사유"
        aria-required="true"
        maxLength={2000}
        disabled={busy}
        value={reason}
        {...(missing
          ? { error: "철회하는 까닭을 적어 주세요." }
          : {
              help: "철회하는 까닭을 적어 주세요. 2,000자까지 적을 수 있어요.",
            })}
        onChange={(e) => setReason(e.target.value)}
      />
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <button type="submit" className="quiet-button" disabled={busy}>
        {busy ? "철회하는 중…" : "제보 철회"}
      </button>
      <ConfirmDialog
        open={asking}
        title="제보를 철회할까요?"
        description="철회하면 이 제보는 더 검토하지 않아요. 되돌릴 수 없어요."
        confirmLabel="철회하기"
        onCancel={() => setAsking(false)}
        onConfirm={() => void withdraw()}
      />
    </form>
  );
}
