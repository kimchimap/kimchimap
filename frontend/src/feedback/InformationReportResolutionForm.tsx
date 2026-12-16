import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AdminState, FormActions } from "../admin/AdminPage";
import { focusField, submitFailure } from "../admin/errors";
import { useAdminToast } from "../admin/toast";
import { CheckField, ChoiceGroup } from "../admin/fields";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import {
  correctionDraft,
  correctionErrors,
  getAdminRestaurant,
  type RestaurantCorrection,
} from "../restaurant/admin-api";
import { RestaurantCorrectionFields } from "../restaurant/RestaurantCorrectionFields";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { TextAreaField } from "../ui/Field";
import { Skeleton } from "../ui/Skeleton";
import { resolveReport, type Detail } from "./api";

export function InformationReportResolutionForm({
  report,
  onReload,
}: {
  report: Detail;
  onReload: () => void;
}) {
  const client = useQueryClient();
  const toast = useAdminToast();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const [decision, setDecision] = useState("DISMISSED");
  const [reason, setReason] = useState("");
  const [editRestaurant, setEditRestaurant] = useState(false);
  const [draft, setDraft] = useState<RestaurantCorrection | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const editing = decision === "RESOLVED" && editRestaurant;
  const restaurant = useQuery({
    queryKey: [
      "private",
      session.member?.id,
      "admin-restaurant",
      report.restaurantId,
    ],
    queryFn: ({ signal }) => getAdminRestaurant(report.restaurantId!, signal),
    enabled: editing && !!report.restaurantId,
    retry: false,
  });
  const current =
    draft ??
    (restaurant.data?.version !== undefined
      ? correctionDraft(restaurant.data)
      : null);
  const mutation = useMutation({
    mutationFn: () =>
      resolveReport(report.id!, {
        expectedVersion: report.version!,
        decision,
        reason: reason.trim(),
        ...(editing && current
          ? { restaurantCorrection: { ...current, reason: reason.trim() } }
          : {}),
      }),
    onSuccess: async () => {
      toast({ message: "신고 처리를 반영했어요." });
      await Promise.all(
        ["private", "restaurant", "restaurant-search", "like-count"].map(
          (key) => client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  function check() {
    const found: Record<string, string> = {};
    if (editing && !current)
      found["issue-edit-restaurant"] =
        "가게 정보를 불러온 뒤 반영하거나, 체크를 풀고 신고만 처리해 주세요.";
    if (editing && current) Object.assign(found, correctionErrors(current));
    if (!reason.trim())
      found["issue-reason"] = "확인한 내용과 처리 사유를 적어 주세요.";
    setErrors(found);
    focusField(Object.keys(found)[0]);
    return !Object.keys(found).length;
  }
  const failure = mutation.isError
    ? submitFailure(mutation.error, {
        conflict:
          "다른 관리자가 이 신고를 먼저 처리했어요. 최신 내용을 다시 확인해 주세요.",
        codes: {
          RESTAURANT_VERSION_CONFLICT: {
            message:
              "그사이 이 가게 정보가 바뀌었어요. 최신 내용을 다시 확인한 뒤 정정해 주세요.",
            conflict: true,
          },
        },
        invalid:
          "반영하지 못했어요. 처리 결과와 처리 사유를 확인해 주세요. 신고한 가게가 그사이 없어졌을 수도 있어요.",
        check: "목록에서 이 신고의 상태를",
      })
    : null;
  return (
    <form
      className="admin-form admin-section"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending || !check()) return;
        if (editing) setConfirming(true);
        else mutation.mutate();
      }}
    >
      <h2>신고 처리</h2>
      <p className="admin-note">
        근거를 확인한 뒤 처리한 내용을 남겨 주세요. 원산지 기록은 원산지
        정정에서 따로 고쳐요.
      </p>
      <fieldset disabled={mutation.isPending}>
        <ChoiceGroup
          name="issue-decision"
          legend="처리 결과"
          hideLegend
          value={decision}
          onChange={(next) => {
            setDecision(next);
            setErrors({});
          }}
          options={[
            { value: "DISMISSED", label: "기각" },
            { value: "RESOLVED", label: "처리 완료" },
          ]}
        />
        {decision === "RESOLVED" && (
          <CheckField
            id="issue-edit-restaurant"
            checked={editRestaurant}
            error={errors["issue-edit-restaurant"]}
            onChange={(checked) => {
              setEditRestaurant(checked);
              setErrors({});
            }}
          >
            가게 정보도 함께 정정
          </CheckField>
        )}
        {editing && (
          <div className="nested-fields">
            {restaurant.isPending ? (
              <Skeleton shape="form" label="가게 정보를 불러오고 있어요." />
            ) : !current ? (
              <AdminState
                inline
                title="가게 정보를 불러오지 못해서 함께 정정할 수 없어요."
                description="다시 시도하거나, 체크를 풀고 신고만 처리해 주세요."
                onRetry={() => void restaurant.refetch()}
              />
            ) : (
              <RestaurantCorrectionFields
                value={current}
                errors={errors}
                onChange={setDraft}
              />
            )}
          </div>
        )}
        <TextAreaField
          id="issue-reason"
          label="확인한 내용과 처리 사유"
          help="신고한 분에게 그대로 보여요. 2,000자까지 적을 수 있어요."
          error={errors["issue-reason"]}
          maxLength={2000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        <FormActions
          label="신고 처리 반영"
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
        title="신고를 처리하고 가게 정보를 고칠까요?"
        description="처리 결과는 되돌릴 수 없어요. 고친 가게 정보는 바로 공개돼요."
        confirmLabel="처리하기"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          mutation.mutate();
        }}
      />
    </form>
  );
}
