import { useRef, useState, useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { getRestaurant } from "../api/client";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { PhotoUpload } from "../media/PhotoUpload";
import { PrivatePhoto } from "../report/PrivatePhoto";
import { formatDay, formatDayTime } from "../ui/dates";
import { TextAreaField } from "../ui/Field";
import { LeaveGuard } from "../ui/LeaveGuard";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { StatePanel } from "../ui/StatePanel";
import { informationReportStatusCodes, statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import {
  categories,
  getReport,
  informationReportError,
  listReports,
  submitReport,
  type Submission,
} from "./api";

const firstCategory = "ORIGIN_CHANGED";

export function NewInformationReportPage() {
  const [params] = useSearchParams();
  const restaurantId = params.get("restaurantId");
  return (
    <main id="main-content">
      <h1>정보 오류 신고</h1>
      <MemberGate>
        {restaurantId ? (
          <NewReport restaurantId={restaurantId} />
        ) : (
          <StatePanel
            title="신고할 가게를 먼저 골라 주세요"
            description="가게 상세에서 정보 오류 신고하기를 누르면 돼요."
          >
            <Link className="primary-button" to="/">
              지도에서 가게 찾기
            </Link>
          </StatePanel>
        )}
      </MemberGate>
    </main>
  );
}

function NewReport({ restaurantId }: { restaurantId: string }) {
  const navigate = useNavigate(),
    client = useQueryClient();
  const [category, setCategory] = useState(firstCategory),
    [description, setDescription] = useState("");
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [checked, setChecked] = useState(false);
  const request = useRef({ body: "", key: "" });
  const released = useRef(false);
  const restaurant = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: ({ signal }) => getRestaurant(restaurantId, signal),
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: async (input: Submission) => {
      const body = JSON.stringify(input);
      if (request.current.body !== body)
        request.current = { body, key: crypto.randomUUID() };
      return submitReport(input, request.current.key);
    },
    onSuccess: async (data) => {
      released.current = true;
      await client.invalidateQueries({ queryKey: ["private"] });
      if (data.id) await navigate(`/information-reports/${data.id}`);
    },
  });
  if (restaurant.isPending)
    return <Skeleton shape="form" label="가게 정보를 불러오고 있어요." />;
  if (restaurant.isError)
    return (
      <StatePanel
        role="alert"
        title="신고할 가게를 찾지 못했어요"
        description="잠시 후 다시 시도해 주세요."
      >
        <button type="button" onClick={() => void restaurant.refetch()}>
          다시 시도
        </button>
        <Link className="text-button" to="/">
          지도로 가기
        </Link>
      </StatePanel>
    );
  const missing = checked && !description.trim();
  return (
    <form
      className="report-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (mutation.isPending || uploading) return;
        setChecked(true);
        if (!description.trim()) {
          document.getElementById("issue-description")?.focus();
          return;
        }
        mutation.mutate({ restaurantId, category, description, mediaIds });
      }}
    >
      <LeaveGuard
        active={
          description !== "" ||
          mediaIds.length > 0 ||
          category !== firstCategory ||
          uploading
        }
        released={released}
        title="작성하던 신고를 두고 나갈까요?"
      />
      <div className="form-subject">
        <h2>{restaurant.data.name}</h2>
        {restaurant.data.address && <p>{restaurant.data.address}</p>}
      </div>
      <Notice>
        신고 내용과 사진은 나와 관리자만 볼 수 있어요. 신고했다고 공개 정보가
        바로 바뀌지는 않아요.
      </Notice>
      <fieldset disabled={mutation.isPending}>
        <legend>오류 내용</legend>
        <fieldset className="choice-list">
          <legend>신고 유형</legend>
          {Object.entries(categories).map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="issue-category"
                value={value}
                checked={category === value}
                onChange={() => setCategory(value)}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <TextAreaField
          id="issue-description"
          label="어떤 정보가 다른가요?"
          aria-required="true"
          maxLength={2000}
          value={description}
          help="개인 연락처 같은 개인정보는 적지 마세요. 2,000자까지 적을 수 있어요."
          {...(missing ? { error: "어떤 정보가 다른지 적어 주세요." } : {})}
          onChange={(e) => setDescription(e.target.value)}
        />
        <PhotoUpload
          title="증빙 사진"
          help="다른 점이 보이는 사진이 있으면 함께 올려 주세요. 올리지 않아도 신고할 수 있어요. 10MB 이하의 JPEG나 PNG만 올릴 수 있고, 얼굴이나 개인 연락처는 보이지 않게 찍어 주세요."
          max={3}
          ids={mediaIds}
          onChange={setMediaIds}
          onBusyChange={setUploading}
        />
      </fieldset>
      {mutation.isError && (
        <Notice tone="error" role="alert">
          {informationReportError(mutation.error)}
        </Notice>
      )}
      <button type="submit" disabled={mutation.isPending || uploading}>
        {mutation.isPending ? "접수 중…" : "신고 접수"}
      </button>
    </form>
  );
}

export function MemberInformationReportsPage() {
  return (
    <main id="main-content">
      <h1>내 신고</h1>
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
    queryKey: [
      "private",
      session.member?.id,
      "information-reports",
      false,
      state,
    ],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      listReports(false, state, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  return (
    <>
      <div className="list-filter">
        <label htmlFor="issue-state">신고 상태</label>
        <select
          id="issue-state"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">전체</option>
          {informationReportStatusCodes.map((code) => (
            <option key={code} value={code}>
              {statusLabel(code)}
            </option>
          ))}
        </select>
      </div>
      {query.isPending ? (
        <Skeleton shape="list" label="신고를 불러오고 있어요." />
      ) : query.isError ? (
        <StatePanel
          role="alert"
          title="신고를 불러오지 못했어요"
          description="잠시 후 다시 시도해 주세요."
        >
          <button type="button" onClick={() => void query.refetch()}>
            다시 시도
          </button>
        </StatePanel>
      ) : !items.length && state ? (
        <StatePanel
          title={`‘${statusLabel(state)}’ 상태인 신고가 없어요`}
          description="다른 상태를 고르거나 전체를 봐 주세요."
        >
          <button type="button" onClick={() => setState("")}>
            전체 보기
          </button>
        </StatePanel>
      ) : !items.length ? (
        <StatePanel
          title="신고한 내용이 없어요"
          description="가게 정보가 실제와 다르면 가게 상세에서 알려 주세요."
        >
          <Link className="primary-button" to="/">
            지도에서 가게 찾기
          </Link>
        </StatePanel>
      ) : (
        <>
          <ul className="record-list">
            {items.map((item) => (
              <li key={item.id}>
                <Link to={`/information-reports/${item.id}`}>
                  <span className="record-title">{item.restaurantName}</span>
                  <StatusBadge code={item.state} />
                  <span className="record-meta">
                    {categories[item.category ?? ""] ?? "신고 유형 확인 필요"}
                  </span>
                  {item.createdAt && (
                    <span className="record-meta">
                      신고한 날 {formatDay(item.createdAt)}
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

export function MemberInformationReportDetailPage() {
  const { id = "" } = useParams();
  return (
    <main id="main-content">
      <Link className="back-link" to="/information-reports">
        신고 목록으로 돌아가기
      </Link>
      <ReportDetail key={id} id={id} />
    </main>
  );
}

function ReportDetail({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "information-report", false, id],
    queryFn: ({ signal }) => getReport(false, id, signal),
    enabled: session.status === "authenticated",
    retry: false,
  });
  const data = query.data;
  return (
    <>
      <div className="title-row">
        <h1>신고 상세</h1>
        {data && <StatusBadge code={data.state} />}
      </div>
      <MemberGate>
        {query.isPending ? (
          <Skeleton shape="detail" label="신고를 불러오고 있어요." />
        ) : !data ? (
          <StatePanel
            role="alert"
            title="신고를 확인하지 못했어요"
            description="잠시 후 다시 시도해 주세요."
          >
            <button type="button" onClick={() => void query.refetch()}>
              다시 시도
            </button>
          </StatePanel>
        ) : (
          <>
            {data.state === "PENDING" && (
              <Notice>
                관리자가 신고 내용을 확인하고 있어요. 결과가 나오면 이 화면에
                적어 둘게요.
              </Notice>
            )}
            <section className="detail-block">
              <h2>{data.restaurantName ?? "가게 이름을 확인하지 못했어요"}</h2>
              <dl className="facts">
                <dt>신고 유형</dt>
                <dd>
                  {categories[data.category ?? ""] ?? "신고 유형 확인 필요"}
                </dd>
                {data.createdAt && (
                  <>
                    <dt>신고한 날</dt>
                    <dd>{formatDayTime(data.createdAt)}</dd>
                  </>
                )}
              </dl>
            </section>
            <section className="detail-block">
              <h3>신고 내용</h3>
              <p className="report-description">{data.description}</p>
            </section>
            <section className="detail-block">
              <h3>증빙 사진</h3>
              {data.mediaIds?.length ? (
                <div className="photo-grid">
                  {data.mediaIds.map((media, index) => (
                    <PrivatePhoto
                      key={media}
                      id={media}
                      index={index}
                      alt={`신고 증빙 사진 ${index + 1}`}
                    />
                  ))}
                </div>
              ) : (
                <p className="empty-message">올린 사진이 없어요.</p>
              )}
            </section>
            {data.resolutionReason && (
              <section className="detail-block">
                <h2>처리 결과</h2>
                <div className="resolution">
                  <p className="report-description">{data.resolutionReason}</p>
                  {data.resolvedAt && (
                    <dl className="facts">
                      <dt>처리한 날</dt>
                      <dd>{formatDayTime(data.resolvedAt)}</dd>
                    </dl>
                  )}
                </div>
              </section>
            )}
            <button
              type="button"
              className="text-button"
              onClick={() => void query.refetch()}
            >
              최신 내용 다시 확인
            </button>
          </>
        )}
      </MemberGate>
    </>
  );
}
