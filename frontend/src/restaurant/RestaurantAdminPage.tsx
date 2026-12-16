import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams, useSearchParams } from "react-router";
import {
  AdminPage,
  AdminState,
  FormActions,
  LoadFailure,
} from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { HistoryLine } from "../admin/fields";
import { wideAdmin } from "../admin/navigation";
import { ApiError } from "../api/client";
import type { components } from "../api/generated";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { TextAreaField, TextField } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { statusLabel } from "../ui/status";
import { StatusBadge } from "../ui/StatusBadge";
import { useMediaQuery } from "../ui/useMediaQuery";
import {
  correctionDraft,
  correctionErrors,
  correctRestaurant,
  findAdminRestaurants,
  getAdminRestaurant,
  type AdminRestaurant,
} from "./admin-api";
import { RestaurantCorrectionFields } from "./RestaurantCorrectionFields";

type Snapshot = components["schemas"]["RestaurantAdminSnapshot"];

export function RestaurantFinderPage() {
  return (
    <AdminPage
      title="가게 정보 정정"
      description="고칠 가게를 이름으로 찾아 주세요. 가게 상세나 오류 신고 처리 화면에서는 바로 들어올 수 있어요."
    >
      <Finder />
    </AdminPage>
  );
}

function Finder() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const wide = useMediaQuery(wideAdmin);
  const [params, setParams] = useSearchParams();
  const term = params.get("name") ?? "";
  const [text, setText] = useState(term);
  const [short, setShort] = useState(false);
  const searching = [...term].length >= 2;
  const query = useQuery({
    queryKey: ["private", session.member?.id, "admin-restaurant-search", term],
    queryFn: ({ signal }) => findAdminRestaurants(term, signal),
    enabled: searching,
    retry: false,
  });
  const items = query.data?.items ?? [];
  return (
    <>
      <form
        className="admin-form admin-search"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const next = text.trim();
          if ([...next].length < 2) {
            setShort(true);
            focusField("restaurant-name");
            return;
          }
          setShort(false);
          if (next === term) void query.refetch();
          else setParams({ name: next });
        }}
      >
        <TextField
          id="restaurant-name"
          label="가게 이름"
          placeholder="예: 김치찌개"
          maxLength={200}
          value={text}
          {...(short
            ? { error: "두 글자 이상 적어 주세요." }
            : { help: "두 글자 이상 적어 주세요." })}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit">찾기</button>
      </form>
      <div className="admin-section">
        {!searching ? (
          <AdminState title="가게 이름을 적고 찾기를 누르면 여기에 결과가 보여요." />
        ) : query.isPending ? (
          <Skeleton shape="list" label="가게를 찾고 있어요." />
        ) : !query.data ? (
          <LoadFailure
            title="찾은 결과를 불러오지 못했어요."
            onRetry={() => void query.refetch()}
          />
        ) : !items.length ? (
          <AdminState
            title="이 이름으로 찾은 가게가 없어요."
            description="이름의 일부만 적거나 다른 이름으로 다시 찾아 보세요."
          />
        ) : (
          <>
            <div className="admin-count-line">
              <p>
                {query.data.truncated
                  ? `먼저 찾은 ${items.length}곳만 보여요. 가게가 더 있으니 이름을 더 자세히 적어 주세요.`
                  : `찾은 가게 ${items.length}곳`}
              </p>
            </div>
            {wide ? (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">가게 이름</th>
                    <th scope="col">주소</th>
                    <th scope="col">영업 상태</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <th scope="row">
                        <Link to={`/admin/restaurants/${item.id}`}>
                          {item.name}
                        </Link>
                      </th>
                      <td>{item.address}</td>
                      <td>
                        <StatusBadge code={`business:${item.businessStatus}`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <ul className="record-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <Link to={`/admin/restaurants/${item.id}`}>
                      <span className="record-title">{item.name}</span>
                      <StatusBadge code={`business:${item.businessStatus}`} />
                      <span className="record-meta">{item.address}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}

export function RestaurantAdminPage() {
  const { id = "" } = useParams();
  return (
    <AdminPage
      title="가게 정보 정정"
      description="가게 이름, 주소, 영업 상태, 위치, 전화번호를 고쳐요. 원산지를 확인한 날짜는 여기서 바뀌지 않아요."
    >
      <RestaurantEditor key={id} id={id} />
    </AdminPage>
  );
}

function RestaurantEditor({ id }: { id: string }) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "admin-restaurant", id],
    queryFn: ({ signal }) => getAdminRestaurant(id, signal),
    retry: false,
  });
  if (query.isPending)
    return <Skeleton shape="form" label="가게 정보를 불러오고 있어요." />;
  if (!query.data)
    return query.error instanceof ApiError && query.error.status === 404 ? (
      <>
        <AdminState
          title="이 가게를 찾을 수 없어요."
          description="주소가 바뀌었거나 없는 가게예요. 이름으로 다시 찾아 주세요."
        />
        <Link className="admin-link" to="/admin/restaurants">
          가게 다시 찾기
        </Link>
      </>
    ) : (
      <LoadFailure
        title="가게 정보를 불러오지 못했어요."
        onRetry={() => void query.refetch()}
      />
    );
  const audits = query.data.corrections ?? [];
  return (
    <div className="admin-columns">
      <CorrectionForm
        key={query.data.version}
        id={id}
        data={query.data}
        onReload={() => void query.refetch()}
      />
      <section className="admin-history">
        <h2>정정 이력</h2>
        <p className="admin-note">최근 100건까지 보여요.</p>
        {audits.length ? (
          <ol className="history-list">
            {audits.map((audit) => (
              <HistoryLine key={audit.id} when={audit.createdAt}>
                <p>{audit.reason}</p>
                <details>
                  <summary>
                    <span className="when-closed">바꾸기 전과 뒤 보기</span>
                    <span className="when-open">접기</span>
                  </summary>
                  <Changes before={audit.before} after={audit.after} />
                </details>
              </HistoryLine>
            ))}
          </ol>
        ) : (
          <AdminState title="아직 정정한 적이 없어요." />
        )}
      </section>
    </div>
  );
}

function CorrectionForm({
  id,
  data,
  onReload,
}: {
  id: string;
  data: AdminRestaurant;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const [initial] = useState(() => correctionDraft(data));
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [unchanged, setUnchanged] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      correctRestaurant(id, { ...value, reason: value.reason.trim() }),
    onSuccess: async () => {
      toast({ message: "가게 정보 정정을 반영했어요." });
      await Promise.all(
        ["private", "restaurant", "restaurant-search", "like-count"].map(
          (key) => client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  function check() {
    const found = correctionErrors(value);
    if (!value.reason.trim())
      found["correction-reason"] = "정정 사유와 확인한 근거를 적어 주세요.";
    const same = (
      ["name", "address", "businessStatus", "latitude", "longitude"] as const
    ).every((key) => value[key] === initial[key]);
    const idle =
      same && (value.phone ?? "").trim() === (initial.phone ?? "").trim();
    setErrors(found);
    setUnchanged(idle && !Object.keys(found).length);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length && !idle;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "그사이 다른 관리자가 이 가게 정보를 고쳤어요. 최신 내용을 다시 확인한 뒤 고쳐 주세요.",
        invalid:
          "반영하지 못했어요. 좌표 범위와 전화번호 형식을 확인해 주세요.",
        missing: "이 가게를 찾을 수 없어요.",
        check: "정정 이력을",
      })
    : null;
  const status = data.snapshot?.businessStatus;
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending || !check()) return;
        if (value.businessStatus === "CLOSED" && status !== "CLOSED")
          setConfirming(true);
        else mutation.mutate();
      }}
    >
      <div className="title-row">
        <h2>{data.snapshot?.name}</h2>
        <StatusBadge code={`business:${status}`} />
      </div>
      <Link className="admin-link" to={`/restaurants/${id}`}>
        공개된 가게 상세 보기
      </Link>
      <fieldset disabled={mutation.isPending}>
        <RestaurantCorrectionFields
          value={value}
          errors={errors}
          onChange={(next) => {
            setValue(next);
            setUnchanged(false);
          }}
        />
        <TextAreaField
          id="correction-reason"
          label="정정 사유와 확인한 근거"
          help="무엇을 보고 고쳤는지 적어 주세요. 정정 이력에 남아요."
          error={errors["correction-reason"]}
          maxLength={2000}
          value={value.reason}
          onChange={(event) =>
            setValue({ ...value, reason: event.target.value })
          }
        />
        <p className="admin-note">
          필수 확인에 체크해야 반영할 수 있어요. 전화번호를 적었다면 확인 두
          개에 모두 체크해 주세요.
        </p>
        {unchanged && (
          <Notice tone="error" role="alert">
            바꾼 내용이 없어요. 고칠 곳을 바꾼 뒤 반영해 주세요.
          </Notice>
        )}
        <FormActions
          label="가게 정보 정정 반영"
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
        title="이 가게를 폐업으로 바꿀까요?"
        description="폐업으로 바꾸면 지도와 공개 상세에서 빠져요. 원산지 근거와 변경 이력은 남아요."
        confirmLabel="폐업으로 바꾸기"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          mutation.mutate();
        }}
      />
    </form>
  );
}

function Changes({
  before,
  after,
}: {
  before: Snapshot | undefined;
  after: Snapshot | undefined;
}) {
  const rows: [string, (value: Snapshot | undefined) => string][] = [
    ["가게 이름", (value) => value?.name ?? "없음"],
    ["주소", (value) => value?.address ?? "없음"],
    [
      "영업 상태",
      (value) => statusLabel(`business:${value?.businessStatus ?? "UNKNOWN"}`),
    ],
    [
      "위도, 경도",
      (value) =>
        value?.latitude != null && value.longitude != null
          ? `${value.latitude}, ${value.longitude}`
          : "없음",
    ],
    ["전화번호", (value) => value?.phone || "없음"],
    [
      "공개 설정",
      (value) =>
        value?.published ? "공개 대상 (원산지 조건은 따로 적용)" : "비공개",
    ],
  ];
  return (
    <table className="admin-table">
      <thead>
        <tr>
          <th scope="col">항목</th>
          <th scope="col">바꾸기 전</th>
          <th scope="col">바꾼 뒤</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, read]) => {
          const changed = read(before) !== read(after);
          return (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="is-dim">{read(before)}</td>
              <td className={changed ? "is-strong" : "is-dim"}>
                {read(after)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
