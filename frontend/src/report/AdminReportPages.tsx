import { useState, useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import {
  AdminPage,
  AdminSplit,
  AdminState,
  FormActions,
  LoadFailure,
  MoreRows,
} from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { CheckField, ChoiceGroup, Facts, HistoryLine } from "../admin/fields";
import { getRestaurant } from "../api/client";
import type { components } from "../api/generated";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { LocationPreview } from "../map/LocationPreview";
import { placeUrl } from "./place";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatDay, formatPlainDay } from "../ui/dates";
import { SelectField, TextAreaField } from "../ui/Field";
import { Skeleton, SkeletonWord } from "../ui/Skeleton";
import { reportStatusCodes, statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import {
  getCatalogs,
  getReport,
  getReports,
  reportPath,
  sendReport,
  usages,
  type Claim,
  type Report,
} from "./api";
import { classificationLabels } from "./labels";
import { PrivatePhoto } from "./PrivatePhoto";

const countNames: Record<string, string> = {
  "": "전체 제보",
  PENDING: "검토 대기",
  NEEDS_MORE_INFO: "보완을 요청한 제보",
  APPROVED: "승인한 제보",
  REJECTED: "반려한 제보",
  WITHDRAWN: "철회된 제보",
};

export function AdminReportsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="제보 검수"
      back={
        id
          ? {
              to: `/admin/reports${params.size ? `?${params}` : ""}`,
              label: "제보 목록으로 돌아가기",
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
            title="고른 제보가 없어요."
            description="왼쪽 목록에서 제보를 고르면 여기에 내용이 보여요."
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
    queryKey: ["private", session.member?.id, "reports", true, state],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      getReports(true, state, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  const total = query.data?.pages.at(-1)?.totalCount ?? items.length;
  return (
    <>
      <div className="admin-form">
        <SelectField
          id="report-state"
          label="상태"
          value={state}
          onChange={(event) => onState(event.target.value)}
        >
          <option value="">전체</option>
          {reportStatusCodes.map((code) => (
            <option key={code} value={code}>
              {statusLabel(code)}
            </option>
          ))}
        </SelectField>
      </div>
      {query.isPending ? (
        <Skeleton shape="list" label="제보를 불러오고 있어요." />
      ) : !query.data ? (
        <LoadFailure
          title="제보 목록을 불러오지 못했어요."
          onRetry={() => void query.refetch()}
        />
      ) : !items.length ? (
        <AdminState
          title={
            state === "PENDING"
              ? "검토할 제보가 없어요."
              : "이 상태의 제보가 없어요."
          }
          description="다른 상태의 제보를 보려면 위에서 상태를 바꿔 주세요."
        />
      ) : (
        <>
          <div className="admin-count-line">
            <p>
              {countNames[state] ?? "제보"} {total}건
              {total > items.length && ` 가운데 ${items.length}건`}
            </p>
          </div>
          <ul className="record-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  to={`/admin/reports/${item.id}${search}`}
                  aria-current={item.id === selected ? "true" : undefined}
                >
                  <span className="record-title">{item.restaurantName}</span>
                  <StatusBadge code={item.state} />
                  <span className="record-meta">
                    {item.newLocation ? "새 가게 제보" : "이미 있는 가게 제보"}
                  </span>
                  <span className="record-meta">
                    제보한 날 {formatDay(item.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <MoreRows query={query} failure="제보를 더 불러오지 못했어요." />
        </>
      )}
    </>
  );
}

function ReportDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "report", true, id],
    queryFn: ({ signal }) => getReport(true, id, signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="detail" label="제보를 불러오고 있어요." />;
  const report = query.data;
  const submission = report?.submission;
  if (!report || !submission)
    return (
      <LoadFailure
        title="제보 내용을 불러오지 못했어요."
        onRetry={() => void query.refetch()}
      />
    );
  const place = submission.newRestaurant;
  const address = report.restaurantAddress ?? place?.address;
  return (
    <>
      <div className="title-row">
        <h2>{report.restaurantName ?? place?.name}</h2>
        <StatusBadge code={report.state} />
      </div>
      <Facts
        rows={[
          [
            "제보 종류",
            place?.placeId
              ? "검색한 새 가게 제보"
              : place
                ? "위치만 고른 예전 제보"
                : "이미 있는 가게 제보",
          ],
          ...(address ? ([["주소", address]] as [string, string][]) : []),
          ...(place?.phone
            ? ([["전화번호", place.phone]] as [string, string][])
            : []),
          ["제보한 날", formatDay(report.createdAt)],
        ]}
      />
      {place && (
        <>
          <LocationPreview
            latitude={place.latitude}
            longitude={place.longitude}
          />
          <Facts
            rows={[
              [
                place.placeId ? "검색한 장소 위치" : "찍은 위치",
                `위도 ${place.latitude.toFixed(5)}, 경도 ${place.longitude.toFixed(5)}`,
              ],
            ]}
          />
          {place.placeId && (
            <p>
              제보한 분이 카카오 장소 검색에서 고른 가게예요.{" "}
              <a
                href={placeUrl(place.placeId)}
                target="_blank"
                rel="noreferrer"
              >
                카카오맵에서 가게 확인하기
              </a>
            </p>
          )}
        </>
      )}
      <section className="admin-section">
        <h2>제보 내용</h2>
        <Facts
          rows={[
            ["메뉴 또는 품목", submission.scopeName],
            ["사용 용도", usages[submission.usage] ?? "용도 미확인"],
            ["표시판을 확인한 날", formatPlainDay(submission.observedOn)],
          ]}
        />
        <ClaimTable claims={submission.claims} />
        <h3>표시판 사진</h3>
        <div className="photo-grid">
          {submission.mediaIds.map((mediaId, index) => (
            <PrivatePhoto key={mediaId} id={mediaId} index={index} />
          ))}
        </div>
      </section>
      <section className="admin-section">
        <h2>검토 이력</h2>
        {report.reviews?.length ? (
          <ol className="history-list">
            {report.reviews.map((review, index) => (
              <HistoryLine
                key={index}
                when={review.createdAt}
                badge={<StatusBadge code={review.decision} />}
              >
                <p>{review.reason}</p>
              </HistoryLine>
            ))}
          </ol>
        ) : (
          <p className="admin-note">아직 검토한 적이 없어요.</p>
        )}
      </section>
      {report.state === "PENDING" ? (
        <ReviewForm
          key={report.version}
          report={report}
          onReload={() => void query.refetch()}
        />
      ) : (
        <section className="admin-section">
          {report.state === "APPROVED" && report.restaurantId ? (
            <>
              <p className="admin-note">
                이미 처리한 제보예요. 공개된 내용을 바꾸려면 원산지 정정이나
                가게 정보 정정에서 고쳐 주세요.
              </p>
              <div className="admin-links">
                <Link to={`/restaurants/${report.restaurantId}`}>
                  공개된 가게 상세 보기
                </Link>
                <Link
                  to={`/admin/origins?status=&name=${encodeURIComponent(report.restaurantName ?? "")}`}
                >
                  원산지 정정으로 가기
                </Link>
                <Link to={`/admin/restaurants/${report.restaurantId}`}>
                  가게 정보 정정으로 가기
                </Link>
              </div>
            </>
          ) : (
            <p className="admin-note">
              {report.state === "NEEDS_MORE_INFO"
                ? "보완을 요청한 제보예요. 제보한 분이 고쳐서 다시 내면 검토 대기로 돌아와요."
                : "이미 처리한 제보예요."}
            </p>
          )}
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

function ClaimTable({ claims }: { claims: Claim[] }) {
  const catalogs = useQuery({
    queryKey: ["catalogs"],
    queryFn: ({ signal }) => getCatalogs(signal),
    retry: false,
  });
  return (
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col">재료</th>
          <th scope="col">원산지 구분</th>
          <th scope="col">표시판 원문</th>
        </tr>
      </thead>
      <tbody>
        {claims.map((claim) => {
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
            <tr key={claim.ingredientId}>
              <th scope="row">
                {catalogs.isPending ? (
                  <SkeletonWord label="재료 이름을 불러오고 있어요." />
                ) : (
                  (catalogs.data?.ingredients.find(
                    (item) => item.id === claim.ingredientId,
                  )?.name ?? "재료 이름을 확인하지 못했어요")
                )}
              </th>
              <td>
                {classificationLabels[claim.classification] ??
                  "원산지 구분을 확인하지 못했어요"}
                {countries.length > 0 && (
                  <span className="is-dim"> ({countries.join(", ")})</span>
                )}
              </td>
              <td>{claim.originalExpression}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const reasonCopy: Record<string, { label: string; help: string }> = {
  APPROVED: {
    label: "검수 사유",
    help: "무엇을 보고 승인했는지 적어 주세요. 2,000자까지 적을 수 있어요.",
  },
  NEEDS_MORE_INFO: {
    label: "보완을 요청하는 이유",
    help: "제보한 분에게 그대로 보여요. 2,000자까지 적을 수 있어요.",
  },
  REJECTED: {
    label: "반려하는 이유",
    help: "제보한 분에게 그대로 보여요. 2,000자까지 적을 수 있어요.",
  },
};

function ReviewForm({
  report,
  onReload,
}: {
  report: Report;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const submission = report.submission!;
  const fresh = !!submission.newRestaurant;
  const [decision, setDecision] = useState("NEEDS_MORE_INFO");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState(submission.scopeId ?? "");
  const [locationReviewed, setLocationReviewed] = useState(false);
  const [kimchiReviewed, setKimchiReviewed] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const approving = decision === "APPROVED";
  const restaurant = useQuery({
    queryKey: ["restaurant", submission.restaurantId],
    queryFn: ({ signal }) => getRestaurant(submission.restaurantId!, signal),
    enabled: !!submission.restaurantId,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: () => {
      const body: components["schemas"]["ReportReviewRequest"] = {
        expectedVersion: report.version!,
        decision,
        reason: reason.trim(),
        locationReviewed,
        kimchiReviewed,
        privacyReviewedMediaIds: approving ? photos : [],
        ...(approving && scope ? { approvedScopeId: scope } : {}),
      };
      return sendReport(`${reportPath(true, report.id)}/reviews`, "POST", body);
    },
    onSuccess: async () => {
      toast({ message: "검수 결과를 반영했어요." });
      await Promise.all(
        ["private", "restaurant", "restaurant-search"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const copy = reasonCopy[decision]!;
  function check() {
    const found: Record<string, string> = {};
    if (approving && !kimchiReviewed)
      found["review-kimchi"] = "승인하려면 이 확인에 체크해 주세요.";
    if (approving && fresh && !locationReviewed)
      found["review-location"] = "승인하려면 이 확인에 체크해 주세요.";
    if (approving && !fresh && !restaurant.isSuccess)
      found["review-scope"] =
        "이 가게의 품목을 불러오지 못했어요. 품목을 다시 불러온 뒤 승인해 주세요.";
    if (!reason.trim()) found["review-reason"] = `${copy.label}를 적어 주세요.`;
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "다른 관리자가 이 제보를 먼저 처리했어요. 최신 내용을 다시 확인해 주세요.",
        codes: {
          RESTAURANT_MATCH_REQUIRED: {
            message:
              "같은 가게로 보이는 곳이 이미 있어서 새 가게로 승인할 수 없어요. 이름이 같고 주소가 같거나 100m 안에 있는 가게를 가게 정보 정정에서 찾아 확인해 주세요.",
            conflict: false,
          },
        },
        invalid:
          "반영하지 못했어요. 검수 결과와 필수 확인, 반영할 메뉴와 용도를 확인해 주세요. 제보한 분이 그사이 제보를 철회했을 수도 있어요.",
        check: "목록에서 이 제보의 상태를",
      })
    : null;
  const shown = photos
    .map((id) => submission.mediaIds.indexOf(id) + 1)
    .sort((a, b) => a - b);
  return (
    <form
      className="admin-form admin-section"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending || !check()) return;
        if (decision === "NEEDS_MORE_INFO") mutation.mutate();
        else setConfirming(true);
      }}
    >
      <h2>검수 결정</h2>
      <fieldset disabled={mutation.isPending}>
        <ChoiceGroup
          name="review-decision"
          legend="검수 결정"
          hideLegend
          value={decision}
          onChange={(next) => {
            setDecision(next);
            setErrors({});
          }}
          options={[
            { value: "APPROVED", label: "승인" },
            { value: "NEEDS_MORE_INFO", label: "보완 요청" },
            { value: "REJECTED", label: "반려" },
          ]}
        />
        {approving && (
          <>
            <p className="admin-note">
              승인하려면 필수 확인에 모두 체크해야 해요.
            </p>
            <CheckField
              id="review-kimchi"
              checked={kimchiReviewed}
              onChange={setKimchiReviewed}
              error={errors["review-kimchi"]}
            >
              표시판의 원산지가 이 김치 품목과 용도에 해당하는지 확인했어요.
              (필수)
            </CheckField>
            {fresh && (
              <CheckField
                id="review-location"
                checked={locationReviewed}
                onChange={setLocationReviewed}
                error={errors["review-location"]}
              >
                위치, 주소, 김치 표시판이 같은 가게 것인지 확인했어요. (필수)
              </CheckField>
            )}
            <SelectField
              id="review-scope"
              label="공개에 반영할 메뉴와 용도"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              error={errors["review-scope"]}
              help={
                fresh
                  ? "새 가게라서 품목을 새로 만들어요."
                  : "이름이 비슷하다는 이유만으로 다른 품목과 합치지 마세요."
              }
            >
              {!submission.scopeId && (
                <option value="">새 품목으로 만들기</option>
              )}
              {restaurant.data?.scopes
                ?.filter((item) => item.usage === submission.usage)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}, {usages[item.usage ?? ""] ?? "용도 미확인"}
                  </option>
                ))}
            </SelectField>
            {restaurant.isError && (
              <div className="admin-links">
                <button type="button" onClick={() => void restaurant.refetch()}>
                  품목 다시 불러오기
                </button>
              </div>
            )}
            <p className="field-title" id="review-photos">
              사진 공개
            </p>
            <p className="field-help">
              사진 공개는 선택이에요. 개인정보가 보이지 않는 사진만 체크해
              주세요.
            </p>
            {submission.mediaIds.map((mediaId, index) => (
              <CheckField
                key={mediaId}
                id={`review-photo-${index + 1}`}
                checked={photos.includes(mediaId)}
                onChange={(checked) =>
                  setPhotos(
                    checked
                      ? [...photos, mediaId]
                      : photos.filter((item) => item !== mediaId),
                  )
                }
              >
                사진 {index + 1}에 개인정보가 없고, 정제본을 공개해도 돼요.
              </CheckField>
            ))}
          </>
        )}
        <TextAreaField
          id="review-reason"
          label={copy.label}
          help={copy.help}
          error={errors["review-reason"]}
          maxLength={2000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <FormActions
          label="검수 결과 반영"
          busyLabel="반영하는 중"
          busy={mutation.isPending}
          verb="반영"
          invalid={Object.keys(errors).length > 0}
          failure={failure}
          onReload={onReload}
        />
      </fieldset>
      <ConfirmDialog
        open={confirming}
        title={approving ? "이 제보를 승인할까요?" : "이 제보를 반려할까요?"}
        description={
          approving
            ? `승인하면 원산지 정보가 지도에 공개돼요. ${shown.length ? `사진 ${shown.join(", ")}도 함께 공개돼요. ` : ""}공개한 뒤에는 원산지 정정에서만 고칠 수 있어요.`
            : "반려하면 되돌릴 수 없어요. 적은 이유는 제보한 분에게 그대로 보여요."
        }
        confirmLabel={approving ? "승인하기" : "반려하기"}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          mutation.mutate();
        }}
      />
    </form>
  );
}
