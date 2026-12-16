import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";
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
import { CheckField, Facts, HistoryLine } from "../admin/fields";
import { wideAdmin } from "../admin/navigation";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { usages } from "../report/api";
import { classificationLabels } from "../report/labels";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatDay } from "../ui/dates";
import { SelectField, TextAreaField, TextField } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import { useMediaQuery } from "../ui/useMediaQuery";
import {
  correctOrigin,
  originDetail,
  originGroups,
  type Detail,
} from "./admin-api";
import { evidenceNames } from "./evidence";

const statuses = ["DISPUTED", "CURRENT", "UNAVAILABLE"];
const countNames: Record<string, string> = {
  "": "전체 판정",
  DISPUTED: "상충해서 검토가 필요한 판정",
  CURRENT: "공개 중인 판정",
  UNAVAILABLE: "공개할 수 있는 정보가 없는 판정",
};

export function OriginAdminPage() {
  const { scopeId, ingredientId } = useParams();
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="원산지 정정"
      back={
        scopeId && ingredientId
          ? {
              to: `/admin/origins${params.size ? `?${params}` : ""}`,
              label: "원산지 목록으로 돌아가기",
            }
          : undefined
      }
      description="메뉴, 용도, 재료별 근거를 확인하고 잘못된 기록만 철회해요. 새 원산지는 사진과 함께 제보하고 검수를 거쳐 추가해요."
    >
      <Origins />
    </AdminPage>
  );
}

function Origins() {
  const { scopeId, ingredientId } = useParams();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "DISPUTED";
  const name = params.get("name") ?? "";
  const search = params.size ? `?${params}` : "";
  const picked = !!scopeId && !!ingredientId;
  function filter(next: { status?: string; name?: string }) {
    const merged = { status, name, ...next };
    const query = new URLSearchParams();
    if (merged.status !== "DISPUTED") query.set("status", merged.status);
    if (merged.name) query.set("name", merged.name);
    setParams(query, { replace: true });
  }
  return (
    <AdminSplit
      layout="even"
      selected={picked}
      list={
        <OriginList
          status={status}
          name={name}
          search={search}
          selected={picked ? `${scopeId}/${ingredientId}` : ""}
          onFilter={filter}
        />
      }
      detail={
        picked ? (
          <OriginDetails
            key={`${scopeId}/${ingredientId}`}
            scope={scopeId}
            ingredient={ingredientId}
          />
        ) : (
          <AdminState
            title="고른 원산지가 없어요."
            description="왼쪽 목록에서 줄을 고르면 여기에 근거 기록이 보여요."
          />
        )
      }
    />
  );
}

function OriginList({
  status,
  name,
  search,
  selected,
  onFilter,
}: {
  status: string;
  name: string;
  search: string;
  selected: string;
  onFilter: (next: { status?: string; name?: string }) => void;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const wide = useMediaQuery(wideAdmin);
  const [text, setText] = useState(name);
  const applyName = useEffectEvent((next: string) => onFilter({ name: next }));
  useEffect(() => {
    // 글자를 칠 때마다 찾지 않도록 잠깐 멈춘 뒤에 목록을 바꾼다.
    const next = text.trim();
    if (next === name) return;
    const timer = window.setTimeout(() => applyName(next), 400);
    return () => window.clearTimeout(timer);
  }, [text, name]);
  const groups = useInfiniteQuery({
    queryKey: ["private", session.member?.id, "origin-groups", status, name],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      originGroups(status, name, pageParam, signal),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    retry: false,
  });
  const items = groups.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  const total = groups.data?.pages.at(-1)?.totalCount ?? items.length;
  const path = (scope?: string, ingredient?: string) =>
    `/admin/origins/${scope}/${ingredient}${search}`;
  return (
    <>
      <div className="admin-form admin-filters">
        <TextField
          id="origin-name"
          label="가게 이름으로 찾기"
          placeholder="가게 이름"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <SelectField
          id="origin-state"
          label="공개 판정"
          value={status}
          onChange={(event) => onFilter({ status: event.target.value })}
        >
          <option value="">전체</option>
          {statuses.map((code) => (
            <option key={code} value={code}>
              {statusLabel(`origin:${code}`)}
            </option>
          ))}
        </SelectField>
      </div>
      {groups.isPending ? (
        <Skeleton shape="list" label="원산지 판정을 불러오고 있어요." />
      ) : !groups.data ? (
        <LoadFailure
          title="원산지 목록을 불러오지 못했어요."
          onRetry={() => void groups.refetch()}
        />
      ) : (
        <>
          <div className="admin-count-line">
            <p>
              {countNames[status] ?? "판정"} {total}건
              {total > items.length && ` 가운데 ${items.length}건`}
            </p>
            <button
              type="button"
              className="text-button"
              onClick={() => void groups.refetch()}
            >
              목록 새로 고침
            </button>
          </div>
          {!items.length ? (
            <AdminState
              title="이 판정에 해당하는 원산지가 없어요."
              description={
                name
                  ? "가게 이름이나 공개 판정을 바꿔서 다시 찾아보세요."
                  : "공개 판정을 바꿔서 다시 찾아보세요."
              }
            />
          ) : wide ? (
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">가게</th>
                  <th scope="col">품목</th>
                  <th scope="col">용도</th>
                  <th scope="col">재료</th>
                  <th scope="col">공개 판정</th>
                </tr>
              </thead>
              <tbody>
                {items.map((group) => {
                  const key = `${group.scopeId}/${group.ingredientId}`;
                  return (
                    <tr
                      key={key}
                      className={key === selected ? "is-current" : undefined}
                    >
                      <th scope="row">
                        <Link
                          to={path(group.scopeId, group.ingredientId)}
                          aria-current={key === selected ? "true" : undefined}
                        >
                          {group.restaurantName}
                        </Link>
                      </th>
                      <td>{group.scopeName}</td>
                      <td>{usages[group.usage ?? ""] ?? "용도 미확인"}</td>
                      <td>{group.ingredientName}</td>
                      <td>
                        <StatusBadge code={`origin:${group.status}`} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <ul className="record-list">
              {items.map((group) => (
                <li key={`${group.scopeId}/${group.ingredientId}`}>
                  <Link to={path(group.scopeId, group.ingredientId)}>
                    <span className="record-title">{group.restaurantName}</span>
                    <StatusBadge code={`origin:${group.status}`} />
                    <span className="record-meta">
                      {group.scopeName},{" "}
                      {usages[group.usage ?? ""] ?? "용도 미확인"},{" "}
                      {group.ingredientName}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <MoreRows query={groups} failure="원산지를 더 불러오지 못했어요." />
          {groups.data.pages.some((page) => page.truncated) && (
            <p className="admin-note">
              한 번에 볼 수 있는 만큼만 나왔어요. 보이는 항목이 전부가 아니니
              가게 이름이나 공개 판정으로 좁혀서 확인해 주세요.
            </p>
          )}
        </>
      )}
    </>
  );
}

function OriginDetails({
  scope,
  ingredient,
}: {
  scope: string;
  ingredient: string;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const detail = useQuery({
    queryKey: [
      "private",
      session.member?.id,
      "origin-detail",
      scope,
      ingredient,
    ],
    queryFn: ({ signal }) => originDetail(scope, ingredient, signal),
    retry: false,
  });
  if (detail.isPending)
    return <Skeleton shape="detail" label="근거를 불러오고 있어요." />;
  if (!detail.data?.group)
    return (
      <LoadFailure
        title="근거 기록을 불러오지 못했어요."
        onRetry={() => void detail.refetch()}
      />
    );
  return (
    <CorrectionForm
      key={detail.data.group.version}
      detail={detail.data}
      onReload={() => void detail.refetch()}
    />
  );
}

function day(value?: string) {
  return value ? formatDay(value) : "미상";
}

function CorrectionForm({
  detail,
  onReload,
}: {
  detail: Detail;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const group = detail.group!;
  const records = detail.records ?? [];
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      correctOrigin({
        scopeId: group.scopeId!,
        ingredientId: group.ingredientId!,
        expectedVersion: group.version!,
        withdrawRecordIds: selected,
        reason: reason.trim(),
      }),
    onSuccess: async () => {
      toast({
        message: `기록 ${selected.length}개를 철회하고 다시 판정했어요.`,
      });
      await Promise.all(
        ["private", "restaurant", "restaurant-search"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  function check() {
    const found: Record<string, string> = {};
    const first = records.find((record) => !record.withdrawn)?.id;
    if (!selected.length)
      found[first ? `withdraw-${first}` : "origin-reason"] =
        "철회할 기록을 하나 이상 골라 주세요.";
    if (!reason.trim())
      found["origin-reason"] = "정정 사유와 확인한 근거를 적어 주세요.";
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "그사이 근거 기록이 바뀌었어요. 최신 근거를 다시 확인하고 철회할 기록을 다시 골라 주세요.",
        invalid:
          "철회하지 못했어요. 고른 기록이 이미 철회됐는지 확인해 주세요.",
        check: "정정 이력을",
      })
    : null;
  return (
    <>
      <div className="title-row">
        <h2>{group.restaurantName}</h2>
        <StatusBadge code={`origin:${group.status}`} />
      </div>
      <Facts
        rows={[
          ["품목", group.scopeName],
          ["용도", usages[group.usage ?? ""] ?? "용도 미확인"],
          ["재료", group.ingredientName],
        ]}
      />
      <p className="admin-note">
        철회해도 원문과 이전 이력은 남아요. 실제 납품 원산지를 인증하는 일은
        아니에요.
      </p>
      <div className="admin-links">
        {group.restaurantId && (
          <Link
            to={`/reports/new?restaurantId=${encodeURIComponent(group.restaurantId)}`}
          >
            새 근거와 원산지 제보하기
          </Link>
        )}
        <button type="button" onClick={onReload}>
          최신 근거 다시 확인
        </button>
      </div>
      <form
        className="admin-form admin-section"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending && check()) setConfirming(true);
        }}
      >
        <h2>원산지 근거 기록</h2>
        <fieldset disabled={mutation.isPending}>
          {!records.length && (
            <AdminState title="이 품목에 남아 있는 근거 기록이 없어요." />
          )}
          {records.map((record, index) => (
            <article className="admin-card" key={record.id}>
              {record.withdrawn ? (
                <p className="withdrawn-line">
                  <StatusBadge code="record:WITHDRAWN" />
                  철회한 이유: {record.withdrawalReason}
                </p>
              ) : (
                record.id && (
                  <CheckField
                    id={`withdraw-${record.id}`}
                    checked={selected.includes(record.id)}
                    disabled={
                      selected.length >= 20 && !selected.includes(record.id)
                    }
                    error={errors[`withdraw-${record.id}`]}
                    onChange={(checked) =>
                      setSelected(
                        checked
                          ? [...selected, record.id!]
                          : selected.filter((id) => id !== record.id),
                      )
                    }
                  >
                    이 기록 철회
                    <span className="sr-only"> ({index + 1}번째 기록)</span>
                  </CheckField>
                )
              )}
              <Facts
                rows={[
                  [
                    "원산지 구분",
                    classificationLabels[record.classification ?? ""] ??
                      "원산지 확인 필요",
                  ],
                  ["표시판 원문", record.originalExpression],
                  ["출처", record.sourceName],
                  [
                    "근거 종류",
                    evidenceNames[record.evidenceKind ?? ""] ??
                      "근거 종류 미확인",
                  ],
                ]}
              />
              <dl className="date-grid">
                <div>
                  <dt>관찰한 날</dt>
                  <dd>{day(record.observedAt)}</dd>
                </div>
                <div>
                  <dt>원문이 바뀐 날</dt>
                  <dd>{day(record.sourceUpdatedAt)}</dd>
                </div>
                <div>
                  <dt>관리자가 검토한 날</dt>
                  <dd>{day(record.reviewedAt)}</dd>
                </div>
                <div>
                  <dt>만료일</dt>
                  <dd>{day(record.validUntil)}</dd>
                </div>
              </dl>
              {record.reportId && (
                <Link
                  className="admin-link"
                  to={`/admin/reports/${encodeURIComponent(record.reportId)}?state=`}
                >
                  제보와 증빙 사진 보기
                </Link>
              )}
            </article>
          ))}
          <TextAreaField
            id="origin-reason"
            label="정정 사유와 확인한 근거"
            help={`한 번에 20개까지 철회할 수 있어요. 고른 기록 ${selected.length}개`}
            error={errors["origin-reason"]}
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <FormActions
            label="고른 기록 철회하고 다시 판정"
            busyLabel="철회하는 중"
            busy={mutation.isPending}
            verb="철회"
            invalid={Object.keys(errors).length > 0}
            failure={failure}
            {...(failure?.conflict ? { onReload } : {})}
          />
        </fieldset>
        <ConfirmDialog
          open={confirming}
          title={`고른 기록 ${selected.length}개를 철회할까요?`}
          description="철회하면 되돌릴 수 없고 공개 판정을 바로 다시 계산해요. 원문과 이전 이력은 남아요."
          confirmLabel="철회하기"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            mutation.mutate();
          }}
        />
      </form>
      <section className="admin-section">
        <h2>정정 이력</h2>
        <p className="admin-note">최근 100개까지 보여요.</p>
        {detail.corrections?.length ? (
          <ol className="history-list">
            {detail.corrections.map((audit) => (
              <HistoryLine key={audit.id} when={audit.createdAt}>
                <p>{audit.reason}</p>
              </HistoryLine>
            ))}
          </ol>
        ) : (
          <AdminState title="아직 정정한 적이 없어요." />
        )}
      </section>
    </>
  );
}
