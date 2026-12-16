import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import {
  AdminPage,
  AdminSplit,
  AdminState,
  FormActions,
  LoadFailure,
} from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { ChoiceGroup, Facts } from "../admin/fields";
import { wideAdmin } from "../admin/navigation";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { formatDayTime } from "../ui/dates";
import { TextAreaField } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { StatusBadge } from "../ui/StatusBadge";
import { useMediaQuery } from "../ui/useMediaQuery";
import { getMatch, getMatches, reviewMatch, type MatchDetail } from "./api";

export function MatchesPage() {
  const { id } = useParams();
  return (
    <AdminPage
      title="가게 매칭"
      back={
        id
          ? { to: "/admin/matches", label: "가게 매칭 목록으로 돌아가기" }
          : undefined
      }
      description="수집한 자료와 기존 가게의 주소, 좌표, 외부 식별자를 비교해요. 이름만 같다고 같은 가게로 판단하지 마세요."
    >
      <Matches />
    </AdminPage>
  );
}

function Matches() {
  const { id } = useParams();
  return (
    <AdminSplit
      selected={!!id}
      list={<MatchList selected={id} />}
      detail={
        id ? (
          <MatchView key={id} id={id} />
        ) : (
          <AdminState
            title="고른 매칭이 없어요."
            description="왼쪽 목록에서 매칭을 고르면 여기에 비교할 자료가 보여요."
          />
        )
      }
    />
  );
}

function MatchList({ selected }: { selected: string | undefined }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const list = useQuery({
    queryKey: ["private", session.member?.id, "matches"],
    queryFn: ({ signal }) => getMatches(signal),
    retry: false,
  });
  if (list.isPending)
    return <Skeleton shape="list" label="매칭 목록을 불러오고 있어요." />;
  if (!list.data)
    return (
      <LoadFailure
        title="매칭 목록을 불러오지 못했어요."
        onRetry={() => void list.refetch()}
      />
    );
  if (!list.data.length)
    return (
      <AdminState
        title="검토할 가게 매칭이 없어요."
        description="새로 수집한 자료에 비슷한 가게가 있으면 여기에 보여요."
      />
    );
  return (
    <>
      <div className="admin-count-line">
        <p>검토 대기 {list.data.length}건. 한 번에 50개까지 보여요.</p>
        <button
          type="button"
          className="text-button"
          onClick={() => void list.refetch()}
        >
          목록 새로 고침
        </button>
      </div>
      <ul className="record-list">
        {list.data.map((item) => {
          const row = (
            <>
              <span className="record-title">
                {item.name ?? "가게 자료 없음"}
              </span>
              <StatusBadge
                code={item.reviewable ? "match:PENDING" : "match:BLOCKED"}
              />
              <span className="record-meta">{item.address ?? "주소 없음"}</span>
              <span className="record-meta">출처 {item.sourceName}</span>
            </>
          );
          return (
            <li key={`${item.sourceId}-${item.externalId}`}>
              {item.reviewable && item.id ? (
                <Link
                  to={`/admin/matches/${item.id}`}
                  aria-current={item.id === selected ? "true" : undefined}
                >
                  {row}
                </Link>
              ) : (
                <div className="record-row">{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {list.data.some((item) => !item.reviewable) && (
        <p className="admin-note">
          수집한 가게 자료가 없으면 확정할 수 없어요. 허가된 소스에서 다음에
          수집할 때 채워져요.
        </p>
      )}
    </>
  );
}

function MatchView({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const detail = useQuery({
    queryKey: ["private", session.member?.id, "match", id],
    queryFn: ({ signal }) => getMatch(id, signal),
    retry: false,
  });
  if (detail.isPending)
    return <Skeleton shape="detail" label="비교할 자료를 불러오고 있어요." />;
  if (!detail.data)
    return (
      <LoadFailure
        title="비교할 자료를 불러오지 못했어요."
        onRetry={() => void detail.refetch()}
      />
    );
  return (
    <MatchForm
      key={detail.data.version}
      data={detail.data}
      onReload={() => void detail.refetch()}
    />
  );
}

// 숫자를 읽었을 때 받침이 있으면 "과", 없으면 "와"를 붙인다.
function withNumber(order: number) {
  return `${order}${[2, 4, 5, 9].includes(order % 10) ? "와" : "과"}`;
}

function point(latitude?: number, longitude?: number) {
  return latitude != null && longitude != null
    ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
    : "없음";
}

function MatchForm({
  data,
  onReload,
}: {
  data: MatchDetail;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const wide = useMediaQuery(wideAdmin);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const candidates = data.candidates ?? [];
  const chosen = candidates.findIndex((candidate) => candidate.id === target);
  const mutation = useMutation({
    mutationFn: () =>
      reviewMatch(data.id!, {
        expectedVersion: data.version!,
        decision: target === "DISTINCT" ? "DISTINCT" : "MATCHED",
        ...(target !== "DISTINCT" ? { restaurantId: target } : {}),
        reason: reason.trim(),
      }),
    onSuccess: async (saved) => {
      toast({
        message: "비교 결과를 반영했어요.",
        ...(saved.restaurantId
          ? {
              action: {
                label: "가게 보기",
                to: `/restaurants/${saved.restaurantId}`,
              },
            }
          : {}),
      });
      await Promise.all(
        ["private", "restaurant"].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  function check() {
    const found: Record<string, string> = {};
    if (!target) found["match-target"] = "결정을 하나 골라 주세요.";
    if (!reason.trim())
      found["match-reason"] = "비교한 근거와 결정 이유를 적어 주세요.";
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "다른 관리자가 이 매칭을 먼저 검토했어요. 목록을 다시 확인해 주세요.",
        codes: {
          RESTAURANT_SOURCE_CONFLICT: {
            message:
              "고른 후보에 같은 출처의 다른 식별자가 있거나 공개된 가게가 아니라서 연결할 수 없어요.",
            conflict: false,
          },
          SOURCE_PERMISSION_REQUIRED: {
            message:
              "이 출처의 이용 허가가 확인되지 않아서 반영할 수 없어요. 수집 관리에서 확인해 주세요.",
            conflict: false,
          },
          SOURCE_COORDINATE_SYSTEM_REQUIRED: {
            message:
              "수집한 자료에 원래 좌표계가 없어서 반영할 수 없어요. 다음에 수집한 자료로 검토해 주세요.",
            conflict: false,
          },
        },
        invalid:
          "반영하지 못했어요. 고른 후보가 연결할 수 있는 가게인지 확인해 주세요.",
        check: "목록에서 이 매칭의 상태를",
      })
    : null;
  const collected = {
    name: data.name ?? "없음",
    address: data.address ?? "없음",
    point: point(data.latitude, data.longitude),
  };
  const columns = candidates.map((candidate, index) => ({
    title: `후보 ${index + 1}`,
    name: candidate.name ?? "없음",
    address: candidate.address ?? "없음",
    point: point(candidate.latitude, candidate.longitude),
  }));
  const rows = [
    ["이름", "name"],
    ["주소", "address"],
    ["좌표", "point"],
  ] as const;
  return (
    <>
      <div className="title-row">
        <h2>{data.name ?? "가게 자료 없음"}</h2>
        <StatusBadge code={`match:${data.state}`} />
      </div>
      <Facts
        rows={[
          ["출처", data.sourceName],
          ["외부 식별자", data.externalId],
          ["수집한 날", formatDayTime(data.observedAt) || "미상"],
          ["원문이 바뀐 날", formatDayTime(data.sourceUpdatedAt) || "미상"],
        ]}
      />
      <section className="admin-section">
        <h2>수집한 자료와 후보 가게</h2>
        {wide ? (
          <table className="admin-table is-compare">
            <thead>
              <tr>
                <th scope="col">항목</th>
                <th scope="col">수집한 자료</th>
                {columns.map((column) => (
                  <th scope="col" key={column.title}>
                    {column.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([label, key]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{collected[key]}</td>
                  {columns.map((column) => (
                    <td
                      key={column.title}
                      className={
                        column[key] === collected[key] ? "is-strong" : "is-dim"
                      }
                    >
                      {column[key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          [{ title: "수집한 자료", ...collected }, ...columns].map((column) => (
            <div className="admin-card" key={column.title}>
              <h3>{column.title}</h3>
              <Facts rows={rows.map(([label, key]) => [label, column[key]])} />
            </div>
          ))
        )}
        <p className="admin-note">
          {wide && "수집한 자료와 같은 값은 진하게, 다른 값은 흐리게 보여요. "}
          수집한 좌표가 없으면 위치를 짐작하지 않고 없음이라고 적어요.
        </p>
      </section>
      {data.state !== "PENDING" ? (
        <section className="admin-section">
          <p className="admin-note">이미 검토한 매칭이에요.</p>
          <div className="admin-links">
            {data.restaurantId && (
              <Link to={`/admin/restaurants/${data.restaurantId}`}>
                가게 정보 보기
              </Link>
            )}
            <button type="button" onClick={onReload}>
              최신 내용 다시 확인
            </button>
          </div>
        </section>
      ) : (
        <form
          className="admin-form admin-section"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending && check()) setConfirming(true);
          }}
        >
          <h2>결정</h2>
          <fieldset disabled={mutation.isPending}>
            <ChoiceGroup
              name="match-target"
              legend="결정"
              hideLegend
              stacked
              value={target}
              error={errors["match-target"]}
              onChange={setTarget}
              options={[
                ...candidates.map((candidate, index) => ({
                  value: candidate.id ?? "",
                  label: `후보 ${withNumber(index + 1)} 같은 가게예요. 기존 가게에 연결해요`,
                })),
                {
                  value: "DISTINCT",
                  label: "다른 가게예요. 수집한 자료로 새 가게를 만들어요",
                },
              ]}
            />
            <p className="admin-note">
              같은 출처의 다른 식별자가 이미 붙은 가게에는 연결할 수 없어요.
              매칭을 검토한 날이 수집일이나 원산지 확인일을 바꾸지는 않아요.
            </p>
            <TextAreaField
              id="match-reason"
              label="비교한 근거와 결정 이유"
              help="이름 말고 무엇을 비교했는지 적어 주세요."
              error={errors["match-reason"]}
              maxLength={2000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <FormActions
              label="비교 결과 반영"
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
            title={
              target === "DISTINCT"
                ? "새 가게로 만들까요?"
                : `후보 ${chosen + 1}에 연결할까요?`
            }
            description={
              target === "DISTINCT"
                ? "수집한 자료로 가게가 새로 생겨요. 만든 뒤에는 이 화면에서 되돌릴 수 없어요."
                : `연결하면 수집한 자료가 ${candidates[chosen]?.name ?? "고른 가게"}에 붙어요. 연결한 뒤에는 이 화면에서 되돌릴 수 없어요.`
            }
            confirmLabel={target === "DISTINCT" ? "새 가게 만들기" : "연결하기"}
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              mutation.mutate();
            }}
          />
        </form>
      )}
    </>
  );
}
