import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  AdminPage,
  AdminSplit,
  AdminState,
  FormActions,
  LoadFailure,
} from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { CheckField, HistoryLine } from "../admin/fields";
import { wideAdmin } from "../admin/navigation";
import { getRestaurant } from "../api/client";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { SelectField, TextAreaField, TextField } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { Skeleton, SkeletonWord } from "../ui/Skeleton";
import { StatusBadge } from "../ui/StatusBadge";
import { useMediaQuery } from "../ui/useMediaQuery";
import {
  getDesignation,
  getDesignations,
  getDesignationSources,
  saveDesignation,
  type Designation,
  type DesignationSource,
  type DesignationView,
} from "./api";

function visibility(
  allowed: boolean | undefined,
  visible: boolean | undefined,
) {
  return `visibility:${allowed ? (visible ? "PUBLIC" : "PRIVATE") : "SUSPENDED"}`;
}

export function DesignationsPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  return (
    <AdminPage
      title="지정 정보"
      back={
        id || params.get("restaurantId")
          ? { to: "/admin/designations", label: "지정 목록으로 돌아가기" }
          : undefined
      }
      description="지정 사실과 적용 품목, 제도 기준을 원문 그대로 기록해요. 지정됐다고 모든 원재료가 국내산이라는 뜻은 아니에요."
    >
      <Designations />
    </AdminPage>
  );
}

function Designations() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const { id } = useParams();
  const [params] = useSearchParams();
  const restaurantId = params.get("restaurantId") ?? "";
  const search = restaurantId ? `?${params}` : "";
  const wide = useMediaQuery(wideAdmin);
  const sources = useQuery({
    queryKey: ["private", session.member?.id, "designation-sources"],
    queryFn: ({ signal }) => getDesignationSources(signal),
    retry: false,
  });
  const detail = id ? (
    <DesignationDetail key={id} id={id} sources={sources.data} />
  ) : !restaurantId ? (
    <AdminState
      title="고른 지정 정보가 없어요."
      description="왼쪽 목록에서 지정 정보를 고르면 여기에 내용이 보여요."
    />
  ) : sources.isPending ? (
    <Skeleton shape="form" label="허가된 출처를 확인하고 있어요." />
  ) : !sources.data ? (
    <LoadFailure
      title="출처의 이용 조건을 불러오지 못했어요."
      onRetry={() => void sources.refetch()}
    />
  ) : !sources.data.length ? (
    <AdminState title="지정 정보를 저장하고 다시 게시할 수 있는 출처가 아직 없어요." />
  ) : (
    <DesignationForm
      key={restaurantId}
      restaurantId={restaurantId}
      sources={sources.data}
    />
  );
  const shopList = (
    <DesignationList
      restaurantId={restaurantId}
      search={search}
      selected={id}
    />
  );
  return (
    <AdminSplit
      layout="even"
      selected={!!id || !!restaurantId}
      list={
        <>
          <section>
            <h2>허가된 출처</h2>
            {sources.isPending ? (
              <Skeleton shape="more" label="허가된 출처를 확인하고 있어요." />
            ) : !sources.data ? (
              <LoadFailure
                inline
                title="출처의 이용 조건을 불러오지 못했어요."
                onRetry={() => void sources.refetch()}
              />
            ) : !sources.data.length ? (
              <AdminState title="지정 정보를 저장하고 다시 게시할 수 있는 출처가 아직 없어요." />
            ) : (
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col">출처</th>
                    <th scope="col">저장과 재게시</th>
                  </tr>
                </thead>
                <tbody>
                  {sources.data.map((source) => (
                    <tr key={source.id}>
                      <th scope="row">{source.name}</th>
                      <td>
                        <StatusBadge code="permission:ALLOWED" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          {shopList}
        </>
      }
      // 좁은 화면에서 가게 상세를 거쳐 오면 그 가게에 이미 있는 지정부터 보여 준다.
      detail={
        !wide && restaurantId && !id ? (
          <>
            {shopList}
            <div className="admin-section">{detail}</div>
          </>
        ) : (
          detail
        )
      }
    />
  );
}

function DesignationList({
  restaurantId,
  search,
  selected,
}: {
  restaurantId: string;
  search: string;
  selected: string | undefined;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const wide = useMediaQuery(wideAdmin);
  const list = useQuery({
    queryKey: ["private", session.member?.id, "designations", restaurantId],
    queryFn: ({ signal }) => getDesignations(restaurantId, signal),
    retry: false,
  });
  return (
    <section className="admin-section">
      <h2>지정 목록</h2>
      <div className="admin-count-line">
        <p>
          {restaurantId
            ? "이 가게의 지정 정보만 보여요."
            : "최근 50개까지 보여요. 새 지정 정보는 가게 상세의 지정 정보 관리에서 추가해요."}
        </p>
        <button
          type="button"
          className="text-button"
          onClick={() => void list.refetch()}
        >
          목록 새로 고침
        </button>
      </div>
      {restaurantId && (
        <Link className="admin-link" to="/admin/designations">
          전체 지정 목록 보기
        </Link>
      )}
      {list.isPending ? (
        <Skeleton shape="list" label="지정 정보를 불러오고 있어요." />
      ) : !list.data ? (
        <LoadFailure
          title="지정 목록을 불러오지 못했어요."
          onRetry={() => void list.refetch()}
        />
      ) : !list.data.length ? (
        <AdminState title="등록된 지정 정보가 없어요." />
      ) : wide ? (
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">가게</th>
              <th scope="col">제도</th>
              <th scope="col">공개</th>
            </tr>
          </thead>
          <tbody>
            {list.data.map((item) => (
              <tr
                key={item.id}
                className={item.id === selected ? "is-current" : undefined}
              >
                <th scope="row">
                  <Link
                    to={`/admin/designations/${item.id}${search}`}
                    aria-current={item.id === selected ? "true" : undefined}
                  >
                    {item.restaurantName}
                  </Link>
                </th>
                <td>{item.schemeName}</td>
                <td>
                  <StatusBadge
                    code={visibility(item.sourceAllowed, item.publiclyVisible)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="record-list">
          {list.data.map((item) => (
            <li key={item.id}>
              <Link to={`/admin/designations/${item.id}${search}`}>
                <span className="record-title">{item.restaurantName}</span>
                <StatusBadge
                  code={visibility(item.sourceAllowed, item.publiclyVisible)}
                />
                <span className="record-meta">{item.schemeName}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DesignationDetail({
  id,
  sources,
}: {
  id: string;
  sources: DesignationSource[] | undefined;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useQuery({
    queryKey: ["private", session.member?.id, "designation", id],
    queryFn: ({ signal }) => getDesignation(id, signal),
    retry: false,
  });
  if (query.isPending || (query.data && !sources))
    return <Skeleton shape="form" label="지정 정보를 불러오고 있어요." />;
  if (!query.data?.designation || !sources)
    return (
      <LoadFailure
        title="지정 정보를 불러오지 못했어요."
        onRetry={() => void query.refetch()}
      />
    );
  const history = query.data.history ?? [];
  return (
    <>
      <DesignationForm
        key={query.data.version}
        restaurantId={query.data.designation.restaurantId}
        sources={sources}
        existing={query.data}
        onReload={() => void query.refetch()}
      />
      <section className="admin-section">
        <h2>변경 이력</h2>
        <p className="admin-note">최근 100개까지 보여요.</p>
        {history.length ? (
          <ol className="history-list">
            {history.map((item) => (
              <HistoryLine key={item.version} when={item.createdAt}>
                <p>{item.reason}</p>
              </HistoryLine>
            ))}
          </ol>
        ) : (
          <AdminState title="아직 바꾼 적이 없어요." />
        )}
      </section>
    </>
  );
}

const dates = [
  ["designatedOn", "지정일"],
  ["expiresOn", "만료일"],
  ["cancelledOn", "취소일"],
] as const;

function DesignationForm({
  restaurantId,
  sources,
  existing,
  onReload,
}: {
  restaurantId: string;
  sources: DesignationSource[];
  existing?: DesignationView;
  onReload?: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Designation>(
    () =>
      existing?.designation ?? {
        restaurantId,
        sourceId: "",
        externalId: "",
        schemeName: "",
        applicableItems: "",
        criteriaOriginal: "",
        publiclyVisible: false,
      },
  );
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const restaurant = useQuery({
    queryKey: ["restaurant", restaurantId],
    queryFn: ({ signal }) => getRestaurant(restaurantId, signal),
    retry: false,
  });
  const allowed = sources.some((source) => source.id === draft.sourceId);
  const mutation = useMutation({
    mutationFn: () => saveDesignation(draft, reason.trim(), existing),
    onSuccess: async (saved) => {
      toast({ message: "지정 정보를 저장했어요." });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["private"] }),
        client.invalidateQueries({ queryKey: ["restaurant", restaurantId] }),
      ]);
      if (!existing && saved.id)
        void navigate(`/admin/designations/${saved.id}`);
    },
  });
  function check() {
    const found: Record<string, string> = {};
    if (!draft.sourceId)
      found["designation-source"] = "허가된 출처를 골라 주세요.";
    else if (!allowed)
      found["designation-source"] =
        "이 출처는 지금 이용 허가가 확인되지 않아서 저장할 수 없어요.";
    if (!draft.externalId.trim())
      found["designation-external"] = "원천 지정 식별자를 적어 주세요.";
    if (!draft.schemeName.trim())
      found["designation-scheme"] = "제도 이름을 적어 주세요.";
    if (!draft.applicableItems.trim())
      found["designation-items"] = "실제 적용 품목과 범위를 적어 주세요.";
    if (!draft.criteriaOriginal.trim())
      found["designation-criteria"] = "제도 기준 원문을 적어 주세요.";
    if (
      draft.designatedOn &&
      draft.expiresOn &&
      draft.expiresOn < draft.designatedOn
    )
      found["designation-expiresOn"] = "만료일은 지정일보다 뒤여야 해요.";
    if (
      draft.designatedOn &&
      draft.cancelledOn &&
      draft.cancelledOn < draft.designatedOn
    )
      found["designation-cancelledOn"] = "취소일은 지정일보다 뒤여야 해요.";
    if (!reason.trim())
      found["designation-reason"] = "확인하거나 바꾼 이유를 적어 주세요.";
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "그사이 다른 관리자가 이 지정 정보를 고쳤어요. 최신 내용을 다시 확인해 주세요.",
        codes: {
          DESIGNATION_EXISTS: {
            message:
              "같은 출처에 같은 식별자가 이미 등록돼 있어요. 지정 목록에서 확인해 주세요.",
            conflict: false,
          },
          DESIGNATION_PERMISSION_REQUIRED: {
            message:
              "이 출처의 이용 허가가 확인되지 않아서 저장할 수 없어요. 허가된 출처를 확인해 주세요.",
            conflict: false,
          },
        },
        invalid:
          "저장하지 못했어요. 출처의 이용 허가와 날짜 순서를 확인해 주세요.",
        check: "변경 이력을",
      })
    : null;
  return (
    <form
      className="admin-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending || !check()) return;
        if (
          draft.cancelledOn &&
          draft.cancelledOn !== existing?.designation?.cancelledOn
        )
          setConfirming(true);
        else mutation.mutate();
      }}
    >
      <div className="title-row">
        <h2>
          {restaurant.isPending ? (
            <SkeletonWord label="가게 이름을 불러오고 있어요." />
          ) : (
            (restaurant.data?.name ?? "가게를 확인하지 못했어요")
          )}
        </h2>
        {existing && (
          <StatusBadge
            code={visibility(allowed, existing.designation?.publiclyVisible)}
          />
        )}
      </div>
      {restaurant.isError ? (
        <Notice tone="error" role="alert">
          가게를 확인하지 못했어요. 지정 정보는 공개된 가게에만 저장할 수
          있어요.
        </Notice>
      ) : (
        <Link className="admin-link" to={`/restaurants/${restaurantId}`}>
          공개된 가게 상세 보기
        </Link>
      )}
      <fieldset disabled={mutation.isPending || !restaurant.isSuccess}>
        <SelectField
          id="designation-source"
          label="허가된 출처"
          disabled={!!existing}
          value={draft.sourceId}
          error={errors["designation-source"]}
          help="출처는 저장한 뒤에는 바꿀 수 없어요."
          onChange={(event) =>
            setDraft({ ...draft, sourceId: event.target.value })
          }
        >
          <option value="">골라 주세요</option>
          {existing && !allowed && (
            <option value={draft.sourceId}>이용 허가가 없는 출처</option>
          )}
          {sources.map((source) => (
            <option key={source.id} value={source.id}>
              {source.name}
            </option>
          ))}
        </SelectField>
        <TextField
          id="designation-external"
          label="원천 지정 식별자"
          readOnly={!!existing}
          maxLength={200}
          value={draft.externalId}
          error={errors["designation-external"]}
          onChange={(event) =>
            setDraft({ ...draft, externalId: event.target.value })
          }
        />
        <TextField
          id="designation-scheme"
          label="제도 이름"
          maxLength={200}
          value={draft.schemeName}
          error={errors["designation-scheme"]}
          onChange={(event) =>
            setDraft({ ...draft, schemeName: event.target.value })
          }
        />
        <TextAreaField
          id="designation-items"
          label="실제 적용 품목과 범위"
          help="2,000자까지 적을 수 있어요."
          maxLength={2000}
          value={draft.applicableItems}
          error={errors["designation-items"]}
          onChange={(event) =>
            setDraft({ ...draft, applicableItems: event.target.value })
          }
        />
        <TextAreaField
          id="designation-criteria"
          label="제도 기준 원문"
          help="5,000자까지 적을 수 있어요."
          maxLength={5000}
          value={draft.criteriaOriginal}
          error={errors["designation-criteria"]}
          onChange={(event) =>
            setDraft({ ...draft, criteriaOriginal: event.target.value })
          }
        />
        <div className="field-row">
          {dates.map(([key, label]) => (
            <TextField
              key={key}
              id={`designation-${key}`}
              label={label}
              type="date"
              value={draft[key] ?? ""}
              error={errors[`designation-${key}`]}
              onChange={(event) => {
                const next = { ...draft };
                if (event.target.value) next[key] = event.target.value;
                else delete next[key];
                setDraft(next);
              }}
            />
          ))}
        </div>
        <p className="field-help">
          원문에 날짜가 없으면 비워 두세요. 지정을 취소할 때는 취소일과 이유를
          남겨요. 이전 이력은 그대로 남아요.
        </p>
        <CheckField
          id="designation-visible"
          checked={draft.publiclyVisible}
          onChange={(checked) =>
            setDraft({ ...draft, publiclyVisible: checked })
          }
        >
          허가된 기준과 품목 범위로 공개
        </CheckField>
        <TextAreaField
          id="designation-reason"
          label="확인하거나 바꾼 이유"
          help="변경 이력에 남아요."
          maxLength={2000}
          value={reason}
          error={errors["designation-reason"]}
          onChange={(event) => setReason(event.target.value)}
        />
        <FormActions
          label="지정 정보 저장"
          busyLabel="저장하는 중"
          busy={mutation.isPending}
          verb="저장"
          invalid={Object.keys(errors).length > 0}
          failure={failure}
          {...(onReload ? { onReload } : {})}
        />
      </fieldset>
      <ConfirmDialog
        open={confirming}
        title="이 지정을 취소로 기록할까요?"
        description="취소일을 저장하면 이 가게의 지정 표시가 공개에서 빠져요. 이전 이력은 남아요."
        confirmLabel="취소로 저장하기"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          mutation.mutate();
        }}
      />
    </form>
  );
}
