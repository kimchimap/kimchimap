import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import {
  AdminPage,
  AdminState,
  FormActions,
  LoadFailure,
  MoreRows,
} from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { ChoiceGroup, Facts } from "../admin/fields";
import { wideAdmin } from "../admin/navigation";
import type { components } from "../api/generated";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatClock, formatDayTime, formatShortDayTime } from "../ui/dates";
import { TextAreaField, TextField } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import { useMediaQuery } from "../ui/useMediaQuery";
import {
  jobEnd,
  modes,
  readAdmin,
  requestRun,
  type Job,
  type Run,
  type Source,
} from "./api";

export function IngestionPage() {
  const { jobId, sourceId } = useParams();
  return (
    <AdminPage
      title="수집 관리"
      back={
        jobId || sourceId
          ? { to: "/admin/ingestion", label: "수집 관리로 돌아가기" }
          : undefined
      }
      description="국내산을 쓰는 품목이 확인된 가게만 수집해요. 원산지 정보가 없는 일반 음식점 전체는 수집하지 않아요. 협회 인증점 사이트의 지정 가게는 자동으로 한꺼번에 수집할 수 없어요."
    >
      <Dashboard />
    </AdminPage>
  );
}

function Dashboard() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const memberId = session.member?.id ?? "";
  const { jobId, sourceId } = useParams();
  const wide = useMediaQuery(wideAdmin);
  const sources = useQuery({
    queryKey: ["private", memberId, "ingestion-sources"],
    queryFn: ({ signal }) => readAdmin<Source[]>("sources", signal),
    retry: false,
  });
  const jobs = useQuery({
    queryKey: ["private", memberId, "ingestion-jobs"],
    queryFn: ({ signal }) => readAdmin<Job[]>("jobs", signal),
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
  const sourceName = (id?: string) =>
    sources.data?.find((source) => source.id === id)?.name ??
    (sources.isPending ? "소스 이름 확인 중" : "이름을 확인하지 못한 소스");
  const panel = jobId ? (
    <JobDetails
      key={jobId}
      id={jobId}
      memberId={memberId}
      sourceName={sourceName}
    />
  ) : sourceId ? (
    sources.isPending ? (
      <Skeleton shape="form" label="소스를 불러오고 있어요." />
    ) : (
      <RunPanel
        key={sourceId}
        source={sources.data?.find((source) => source.id === sourceId)}
      />
    )
  ) : null;
  if (!wide && panel) return panel;
  const jobList = (
    <section>
      <div className="section-head">
        <h2>최근 수집 작업</h2>
        <button
          type="button"
          className="text-button"
          onClick={() => void jobs.refetch()}
        >
          상태 새로 고침
        </button>
      </div>
      <p className="admin-note">
        15초마다 상태를 새로 확인해요.
        {jobs.dataUpdatedAt > 0 &&
          ` 마지막으로 확인한 때는 ${formatClock(new Date(jobs.dataUpdatedAt))}예요.`}{" "}
        최근 50개까지 보여요.
      </p>
      {jobs.isPending ? (
        <Skeleton shape="list" label="작업을 불러오고 있어요." />
      ) : !jobs.data ? (
        <AdminState
          title="수집 작업을 불러오지 못했어요."
          description="15초 뒤에 다시 확인해요."
          onRetry={() => void jobs.refetch()}
        />
      ) : !jobs.data.length ? (
        <AdminState title="아직 수집 작업이 없어요." />
      ) : wide ? (
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">소스</th>
              <th scope="col">방식</th>
              <th scope="col">상태</th>
              <th scope="col">시작</th>
              <th scope="col">끝</th>
            </tr>
          </thead>
          <tbody>
            {jobs.data.map((job) => {
              const end = jobEnd(job);
              return (
                <tr
                  key={job.id}
                  className={job.id === jobId ? "is-current" : undefined}
                >
                  <th scope="row">
                    <Link
                      to={`/admin/ingestion/jobs/${job.id}`}
                      aria-current={job.id === jobId ? "true" : undefined}
                    >
                      {sourceName(job.sourceId)}
                    </Link>
                  </th>
                  <td>{modes[job.mode ?? ""] ?? "미확인"}</td>
                  <td>
                    <StatusBadge code={`job:${job.status}`} />
                  </td>
                  <td className="is-number">
                    {formatShortDayTime(job.requestedAt)}
                  </td>
                  <td className={end ? "is-number" : "is-dim"}>
                    {end
                      ? formatShortDayTime(end)
                      : job.status === "QUEUED"
                        ? "아직 시작 전"
                        : "진행 중"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <ul className="record-list">
          {jobs.data.map((job) => (
            <li key={job.id}>
              <Link to={`/admin/ingestion/jobs/${job.id}`}>
                <span className="record-title">{sourceName(job.sourceId)}</span>
                <StatusBadge code={`job:${job.status}`} />
                <span className="record-meta">
                  {modes[job.mode ?? ""] ?? "미확인"}
                </span>
                <span className="record-meta">
                  시작 {formatDayTime(job.requestedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="admin-note">
        조회 범위 처리 완료는 조회한 범위의 페이지를 다 받았다는 뜻이에요.
        전국의 가게가 최신이거나 모든 레코드가 반영됐다는 뜻은 아니에요.
      </p>
    </section>
  );
  return (
    <>
      <section>
        <h2>수집 소스</h2>
        {sources.isPending ? (
          <Skeleton shape="list" label="소스를 불러오고 있어요." />
        ) : !sources.data ? (
          <LoadFailure
            title="수집 소스를 불러오지 못했어요."
            onRetry={() => void sources.refetch()}
          />
        ) : !sources.data.length ? (
          <AdminState title="등록된 수집 소스가 없어요." />
        ) : wide ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">소스</th>
                <th scope="col">수집과 재게시 조건</th>
                <th scope="col">수집기</th>
                <th scope="col">정기 수집</th>
                <th scope="col">원천 기준 주기</th>
                <th scope="col">할 수 있는 일</th>
              </tr>
            </thead>
            <tbody>
              {sources.data.map((source) => (
                <tr key={source.id}>
                  <th scope="row">{source.name}</th>
                  {sourceFacts(source).map(([label, value]) => (
                    <td key={label}>{value}</td>
                  ))}
                  <td>
                    <SourceAction source={source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          sources.data.map((source) => (
            <div className="admin-card" key={source.id}>
              <h3>{source.name}</h3>
              <Facts rows={sourceFacts(source)} />
              <SourceAction source={source} />
            </div>
          ))
        )}
      </section>
      {wide ? (
        <div className="admin-split is-wide-list admin-block">
          <div className="admin-list">{jobList}</div>
          <div className="admin-detail">
            {panel ?? (
              <AdminState
                title="고른 작업이 없어요."
                description="작업 줄을 고르면 여기에 처리 이력이 보여요. 소스의 수집 실행 요청을 누르면 요청 양식이 열려요."
              />
            )}
          </div>
        </div>
      ) : (
        <div className="admin-section">{jobList}</div>
      )}
    </>
  );
}

function permitted(source: Source) {
  return !!source.collectionAllowed && !!source.republicationAllowed;
}

function period(seconds?: number) {
  if (!seconds) return "미확인";
  return seconds >= 86400
    ? `${Number((seconds / 86400).toFixed(1))}일`
    : `${Math.max(1, Math.round(seconds / 3600))}시간`;
}

function sourceFacts(source: Source): [string, ReactNode][] {
  return [
    [
      "수집과 재게시 조건",
      <StatusBadge
        code={permitted(source) ? "permission:ALLOWED" : "permission:REQUIRED"}
      />,
    ],
    ["수집기", source.adapterAvailable ? "등록됨" : "없음"],
    ["정기 수집", source.scheduled ? "켜짐" : "꺼짐"],
    ["원천 기준 주기", period(source.intervalSeconds)],
  ];
}

// 실행할 수 없는 까닭. 실행할 수 있으면 빈 글을 돌려준다.
function blocked(source: Source) {
  if (!source.domesticQualificationSupported)
    return "국내산을 쓰는지 가려낼 수 없는 소스예요. 새로 수집하거나 다시 시작할 수 없어요.";
  if (!permitted(source) && !source.adapterAvailable)
    return "이용 허가와 수집기가 없어서 실행할 수 없어요.";
  if (!permitted(source)) return "이용 허가가 없어서 실행할 수 없어요.";
  if (!source.adapterAvailable) return "수집기가 없어서 실행할 수 없어요.";
  return "";
}

function SourceAction({ source }: { source: Source }) {
  const reason = blocked(source);
  return reason ? (
    <span className="is-dim">{reason}</span>
  ) : (
    <Link
      className="admin-link"
      to={`/admin/ingestion/sources/${source.id}/run`}
    >
      수집 실행 요청
    </Link>
  );
}

// 낱말 끝에 받침이 있으면 "이에요", 없으면 "예요"를 붙인다.
function polite(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return `${word}${code >= 0 && code <= 11171 && code % 28 ? "이에요" : "예요"}`;
}

function RunPanel({ source }: { source: Source | undefined }) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState("INCREMENTAL");
  const [pages, setPages] = useState("2");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const request = useRef({ body: "", key: "" });
  const mutation = useMutation({
    mutationFn: () => {
      const body: Run = {
        mode,
        pageBudget: Number(pages),
        reason: reason.trim(),
      };
      // 같은 내용을 다시 보낼 때는 같은 요청 키를 써서 페이지 수가 또 늘지 않게 한다.
      const fingerprint = JSON.stringify(body);
      if (request.current.body !== fingerprint)
        request.current = { body: fingerprint, key: crypto.randomUUID() };
      return requestRun(source!.id!, body, request.current.key);
    },
    onSuccess: async (job) => {
      toast({
        message: `수집 실행을 요청했어요. 지금 상태는 ${polite(statusLabel(`job:${job.status}`))}.`,
      });
      await client.invalidateQueries({ queryKey: ["private"] });
      if (job.id) void navigate(`/admin/ingestion/jobs/${job.id}`);
    },
  });
  if (!source?.id || blocked(source))
    return (
      <>
        <AdminState
          title="이 소스는 수집을 실행할 수 없어요."
          description={
            source
              ? blocked(source)
              : "소스를 찾지 못했어요. 수집 소스 목록에서 다시 골라 주세요."
          }
        />
        <Link className="admin-link" to="/admin/ingestion">
          수집 관리로 돌아가기
        </Link>
      </>
    );
  function check() {
    const found: Record<string, string> = {};
    const count = Number(pages);
    if (!Number.isInteger(count) || count < 1 || count > 100)
      found["run-pages"] = "1부터 100까지 적어 주세요.";
    if (!reason.trim())
      found["run-reason"] = "다시 실행하는 이유를 적어 주세요.";
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "진행 중인 작업이 있거나 이용 허가가 바뀌었어요. 작업 상태를 확인한 뒤 다시 요청해 주세요.",
        invalid:
          "요청하지 못했어요. 수집 방식과 페이지 수를 확인해 주세요. 수집할 수 없는 소스일 수도 있어요.",
        unavailable:
          "수집기를 지금 쓸 수 없어요. 인증키와 서버 연결을 확인하고, 작업 상태를 본 뒤 다시 요청해 주세요.",
        check: "작업 목록에서 상태를",
      })
    : null;
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending && check()) setConfirming(true);
      }}
    >
      <h2>수집 실행 요청</h2>
      <Facts rows={[["소스", source.name]]} />
      <fieldset disabled={mutation.isPending}>
        <ChoiceGroup
          name="run-mode"
          legend="수집 방식"
          stacked
          value={mode}
          onChange={setMode}
          options={Object.entries(modes).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <TextField
          id="run-pages"
          label="더 받을 페이지 수"
          type="number"
          min={1}
          max={100}
          value={pages}
          error={errors["run-pages"]}
          help="1부터 100까지 적을 수 있어요. 한 페이지에 최대 100건이에요."
          onChange={(event) => setPages(event.target.value)}
        />
        <TextAreaField
          id="run-reason"
          label="다시 실행하는 이유"
          help="작업 기록에 남아요."
          error={errors["run-reason"]}
          maxLength={2000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <p className="admin-note">
          진행 중인 작업은 이어서 처리해요. 일부만 처리된 작업을 다시 실행하면
          적은 페이지 수만큼 더 받아요. 같은 요청을 다시 보내도 페이지 수가 또
          늘지는 않아요.
        </p>
        <FormActions
          label="수집 실행 요청"
          busyLabel="요청하는 중"
          busy={mutation.isPending}
          verb="요청"
          invalid={Object.keys(errors).length > 0}
          failure={failure}
        >
          <Link className="button" to="/admin/ingestion">
            그만두기
          </Link>
        </FormActions>
      </fieldset>
      <ConfirmDialog
        open={confirming}
        title="수집을 실행할까요?"
        description={`${source.name}에서 ${mode === "FULL" ? "전체 대조로" : "증분 수집으로"} ${Number(pages)}페이지를 더 받아요. 요청한 작업은 이 화면에서 멈출 수 없어요.`}
        confirmLabel="실행 요청하기"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          mutation.mutate();
        }}
      />
    </form>
  );
}

function JobDetails({
  id,
  memberId,
  sourceName,
}: {
  id: string;
  memberId: string;
  sourceName: (id?: string) => string;
}) {
  const path = `jobs/${encodeURIComponent(id)}`;
  const job = useQuery({
    queryKey: ["private", memberId, "ingestion-job", id],
    queryFn: ({ signal }) => readAdmin<Job>(path, signal),
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
  const events = useInfiniteQuery({
    queryKey: ["private", memberId, "ingestion-events", id],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      readAdmin<components["schemas"]["IngestionEventPage"]>(
        `${path}/events?cursor=${pageParam}&limit=50`,
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
  const quarantine = useInfiniteQuery({
    queryKey: ["private", memberId, "ingestion-quarantine", id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      readAdmin<components["schemas"]["IngestionQuarantinePage"]>(
        `${path}/quarantines?limit=50${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""}`,
        signal,
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
    refetchInterval: 15000,
    refetchIntervalInBackground: false,
  });
  const eventItems = events.data?.pages.flatMap((page) => page.items ?? []);
  const quarantined = quarantine.data?.pages.flatMap(
    (page) => page.items ?? [],
  );
  const end = job.data ? jobEnd(job.data) : undefined;
  return (
    <>
      <h2>고른 작업</h2>
      {job.isPending ? (
        <Skeleton shape="detail" label="작업을 불러오고 있어요." />
      ) : !job.data ? (
        <LoadFailure
          inline
          title="수집 작업을 불러오지 못했어요."
          onRetry={() => void job.refetch()}
        />
      ) : (
        <Facts
          rows={[
            ["상태", <StatusBadge code={`job:${job.data.status}`} />],
            ["소스", sourceName(job.data.sourceId)],
            ["방식", modes[job.data.mode ?? ""] ?? "미확인"],
            ["요청한 때", formatDayTime(job.data.requestedAt)],
            [
              "끝난 때",
              end
                ? formatDayTime(end)
                : job.data.status === "QUEUED"
                  ? "아직 시작 전"
                  : "진행 중",
            ],
            ["읽은 레코드", `${job.data.readCount ?? 0}건`],
            ["바뀐 레코드", `${job.data.changedCount ?? 0}건`],
            ["격리된 레코드", `${job.data.quarantinedCount ?? 0}건`],
            [
              "다음 페이지",
              job.data.status !== "SUCCEEDED" && job.data.nextPage
                ? `${job.data.nextPage}페이지`
                : "없음",
            ],
            ["오류 코드", job.data.errorCode ?? "없음"],
          ]}
        />
      )}
      <section className="admin-section">
        <h2>처리 이력</h2>
        {events.isPending ? (
          <Skeleton shape="list" label="처리 이력을 불러오고 있어요." />
        ) : !eventItems ? (
          <LoadFailure
            inline
            title="처리 이력을 불러오지 못했어요."
            onRetry={() => void events.refetch()}
          />
        ) : !eventItems.length ? (
          <AdminState title="아직 처리한 페이지가 없어요." />
        ) : (
          <>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">페이지</th>
                  <th scope="col">상태</th>
                  <th scope="col">오류 코드</th>
                </tr>
              </thead>
              <tbody>
                {eventItems.map((event) => (
                  <tr key={event.id}>
                    <th scope="row">{event.pageNo}페이지</th>
                    <td>
                      <StatusBadge
                        code={
                          !event.errorCode
                            ? "event:DONE"
                            : event.status === "FAILED"
                              ? "event:FAILED"
                              : "event:RETRY"
                        }
                      />
                    </td>
                    <td className={event.errorCode ? undefined : "is-dim"}>
                      {event.errorCode ?? "없음"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <MoreRows
              query={events}
              label="처리 이력 더 보기"
              failure="처리 이력을 더 불러오지 못했어요."
            />
          </>
        )}
      </section>
      <section className="admin-section">
        <h2>격리된 레코드</h2>
        <p className="admin-note">
          오류 코드와 페이지, 행 번호만 보여요. 원문의 개인정보와 비밀값은
          나오지 않아요.
        </p>
        {quarantine.isPending ? (
          <Skeleton shape="list" label="격리 정보를 불러오고 있어요." />
        ) : !quarantined ? (
          <LoadFailure
            inline
            title="격리 정보를 불러오지 못했어요."
            onRetry={() => void quarantine.refetch()}
          />
        ) : !quarantined.length ? (
          <AdminState title="격리된 레코드가 없어요." />
        ) : (
          <>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">페이지</th>
                  <th scope="col">행</th>
                  <th scope="col">오류 코드</th>
                </tr>
              </thead>
              <tbody>
                {quarantined.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.pageNo}페이지</th>
                    <td>{item.rowIndex}행</td>
                    <td>{item.errorCode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <MoreRows
              query={quarantine}
              label="격리 정보 더 보기"
              failure="격리 정보를 더 불러오지 못했어요."
            />
          </>
        )}
      </section>
    </>
  );
}
