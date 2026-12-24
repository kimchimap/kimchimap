import { isKimchiIngredient } from "../origin/kimchi";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { getRestaurant } from "../api/client";
import { PhotoUpload } from "../media/PhotoUpload";
import { ClaimEditor, type ClaimErrors } from "./ClaimEditor";
import { placeUrl, type SearchedPlace } from "./place";
import {
  getCatalogs,
  reportError,
  reportPath,
  sendReport,
  usages,
  type Claim,
  type Report,
  type Submission,
} from "./api";
import { Skeleton } from "../ui/Skeleton";
import { SelectField, TextField } from "../ui/Field";
import { LeaveGuard } from "../ui/LeaveGuard";
import { Notice } from "../ui/Notice";
import { StatePanel } from "../ui/StatePanel";

const photoInput = "report-photos";
const emptyClaim: Claim = {
  ingredientId: "",
  classification: "UNKNOWN",
  components: [],
  originalExpression: "",
};

function today() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
}

// 열쇠는 오류가 난 칸의 id다. 적힌 순서가 화면 순서이며 첫 칸으로 초점을 옮긴다.
function validate(draft: Submission): Record<string, string> {
  const errors: Record<string, string> = {};
  if (draft.newRestaurant) {
    if (!draft.newRestaurant.name.trim())
      errors["new-restaurant-name"] = "가게 이름을 적어 주세요.";
    if (!draft.newRestaurant.address.trim())
      errors["new-restaurant-address"] = "가게 주소를 적어 주세요.";
  }
  if (!draft.scopeName.trim())
    errors["report-name"] = "메뉴나 품목 이름을 적어 주세요.";
  if (!draft.observedOn)
    errors["report-date"] = "표시판을 확인한 날짜를 골라 주세요.";
  else if (draft.observedOn > today())
    errors["report-date"] = "오늘이나 그 전 날짜를 골라 주세요.";
  draft.claims.forEach((claim, index) => {
    if (!claim.ingredientId)
      errors[`claim-${index}-ingredient`] = "식재료를 골라 주세요.";
    if (
      claim.classification === "IMPORTED_SPECIFIED" &&
      !claim.components.length
    )
      errors[`claim-${index}-country`] = "표시된 국가를 골라 주세요.";
    if (claim.classification === "MIXED" && claim.components.length < 2)
      errors[`claim-${index}-mixed`] = "두 개 이상 골라 주세요.";
    if (!claim.originalExpression.trim())
      errors[`claim-${index}-expression`] =
        "표시판에 적힌 글을 그대로 적어 주세요.";
  });
  if (!draft.mediaIds.length)
    errors[photoInput] = "표시판 사진을 1장 이상 올려 주세요.";
  if (!draft.publicationConsent)
    errors["report-consent"] = "공개에 동의해야 제보할 수 있어요.";
  return errors;
}

function claimErrors(errors: Record<string, string>, index: number) {
  const found: ClaimErrors = {};
  for (const part of [
    "ingredient",
    "country",
    "mixed",
    "expression",
  ] as const) {
    const message = errors[`claim-${index}-${part}`];
    if (message) found[part] = message;
  }
  return found;
}

export function ReportForm({
  restaurantId,
  existing,
  location,
  place,
  onSaved,
}: {
  restaurantId?: string;
  location?: { latitude: number; longitude: number };
  /** 검색으로 고른 가게. 이름과 주소를 제보자가 적지 않는다. */
  place?: SearchedPlace;
  existing?: Report;
  onSaved?: () => void;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Submission>(
    () =>
      existing?.submission ?? {
        ...(restaurantId
          ? { restaurantId }
          : place
            ? { newRestaurant: place }
            : {
                newRestaurant: {
                  name: "",
                  address: "",
                  latitude: location?.latitude ?? 0,
                  longitude: location?.longitude ?? 0,
                },
              }),
        scopeName: "",
        usage: "SIDE_DISH",
        observedOn: "",
        claims: [emptyClaim],
        mediaIds: [],
        publicationConsent: false,
      },
  );
  const [initial] = useState(() => JSON.stringify(draft));
  const request = useRef({ body: "", key: "" });
  const released = useRef(false);
  const focusAfterClaims = useRef("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const catalogs = useQuery({
    queryKey: ["catalogs"],
    queryFn: ({ signal }) => getCatalogs(signal),
    retry: false,
  });
  const restaurant = useQuery({
    queryKey: ["restaurant", restaurantId],
    enabled: !!restaurantId,
    queryFn: ({ signal }) => getRestaurant(restaurantId!, signal),
    retry: false,
  });
  const claimCount = draft.claims.length;
  useEffect(() => {
    // 식재료 묶음을 더하거나 지워 초점이 있던 단추가 사라질 때 옮길 곳
    const target = focusAfterClaims.current;
    focusAfterClaims.current = "";
    if (target) document.getElementById(target)?.focus();
  }, [claimCount]);
  const errors = checked ? validate(draft) : {};
  const dirty = JSON.stringify(draft) !== initial || uploading;

  async function submit() {
    if (busy || uploading) return;
    const found = validate(draft);
    const first = Object.keys(found)[0];
    if (first) {
      setChecked(true);
      setError("");
      document.getElementById(first)?.focus();
      return;
    }
    setBusy(true);
    setError("");
    const body = JSON.stringify(draft);
    if (request.current.body !== body)
      request.current = { body, key: crypto.randomUUID() };
    try {
      const result = existing?.id
        ? await sendReport(reportPath(false, existing.id), "PATCH", {
            expectedVersion: existing.version,
            submission: draft,
          })
        : await sendReport(
            reportPath(false),
            "POST",
            draft,
            request.current.key,
          );
      if (!result.id) throw new Error("제보 응답 식별자 누락");
      released.current = true;
      await client.invalidateQueries({ queryKey: ["private"] });
      if (onSaved) onSaved();
      else await navigate(`/reports/${result.id}`);
    } catch (cause) {
      released.current = false;
      setError(reportError(cause));
    } finally {
      setBusy(false);
    }
  }
  if (catalogs.isPending || (!!restaurantId && restaurant.isPending))
    return <Skeleton shape="form" label="제보 양식을 불러오고 있어요." />;
  if (catalogs.isError || (!!restaurantId && restaurant.isError))
    return (
      <StatePanel
        role="alert"
        title="가게와 식재료 정보를 불러오지 못했어요"
        description="잠시 후 다시 시도해 주세요."
      >
        <button
          type="button"
          onClick={() => {
            void catalogs.refetch();
            void restaurant.refetch();
          }}
        >
          다시 시도
        </button>
      </StatePanel>
    );
  const scopes = restaurant.data?.scopes ?? [];
  const ingredients = catalogs.data.ingredients.filter((item) =>
    isKimchiIngredient(item.id),
  );
  const setRestaurant = (
    change: Partial<NonNullable<Submission["newRestaurant"]>>,
  ) =>
    setDraft({
      ...draft,
      newRestaurant: { ...draft.newRestaurant!, ...change },
    });
  return (
    <form
      className="report-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <LeaveGuard
        active={dirty}
        released={released}
        title="작성하던 제보를 두고 나갈까요?"
      />
      {draft.newRestaurant?.placeId ? (
        <div className="form-subject">
          <h2>{draft.newRestaurant.name}</h2>
          <p>{draft.newRestaurant.address}</p>
          {draft.newRestaurant.phone && <p>{draft.newRestaurant.phone}</p>}
          <p className="field-help">
            카카오 장소 검색에서 고른 가게예요. 이름과 주소는 적지 않아도 돼요.
            관리자가 표시판을 확인하고 승인하면 지도에 올라가요.
          </p>
          <a
            href={placeUrl(draft.newRestaurant.placeId)}
            target="_blank"
            rel="noreferrer"
          >
            카카오맵에서 이 가게 보기
          </a>
        </div>
      ) : draft.newRestaurant ? (
        <fieldset disabled={busy}>
          <legend>새 가게 정보</legend>
          <dl className="picked-location">
            <dt>고른 위치</dt>
            <dd>
              위도 {draft.newRestaurant.latitude?.toFixed(5)}, 경도{" "}
              {draft.newRestaurant.longitude?.toFixed(5)}
            </dd>
          </dl>
          <p className="field-help">
            관리자가 위치와 표시판을 확인하고 승인하면 지도에 올라가요.
          </p>
          <TextField
            id="new-restaurant-name"
            label="가게 이름"
            aria-required="true"
            maxLength={200}
            value={draft.newRestaurant.name}
            error={errors["new-restaurant-name"]}
            onChange={(e) => setRestaurant({ name: e.target.value })}
          />
          <TextField
            id="new-restaurant-address"
            label="가게 주소"
            aria-required="true"
            maxLength={500}
            value={draft.newRestaurant.address}
            error={errors["new-restaurant-address"]}
            onChange={(e) => setRestaurant({ address: e.target.value })}
          />
          <TextField
            id="new-restaurant-phone"
            label="가게 전화번호 (선택)"
            type="tel"
            maxLength={64}
            value={draft.newRestaurant.phone ?? ""}
            onChange={(e) => setRestaurant({ phone: e.target.value })}
          />
        </fieldset>
      ) : (
        !existing && (
          <div className="form-subject">
            <h2>{restaurant.data?.name}</h2>
            {restaurant.data?.address && <p>{restaurant.data.address}</p>}
          </div>
        )
      )}
      <Notice>
        표시판에서 직접 본 내용만 적어 주세요. 제보가 승인돼도 식재료 납품이나
        위생, 안전성을 인증하는 건 아니에요.
      </Notice>
      <fieldset disabled={busy}>
        <legend>적용 메뉴·용도</legend>
        {scopes.length > 0 && (
          <SelectField
            id="report-scope"
            label="기존 품목 선택"
            value={draft.scopeId ?? ""}
            onChange={(e) => {
              const scope = scopes.find((item) => item.id === e.target.value);
              const { scopeId: ignored, ...rest } = draft;
              void ignored;
              setDraft(
                scope?.id
                  ? {
                      ...rest,
                      scopeId: scope.id,
                      scopeName: scope.name ?? "",
                      usage: scope.usage ?? "UNKNOWN",
                    }
                  : { ...rest, scopeName: "", usage: "SIDE_DISH" },
              );
            }}
          >
            <option value="">새 품목 제보</option>
            {scopes.map((scope) => (
              <option key={scope.id} value={scope.id}>
                {scope.name}, {usages[scope.usage ?? ""]}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          id="report-name"
          label="메뉴 또는 제공 품목 이름"
          aria-required="true"
          maxLength={200}
          readOnly={!!draft.scopeId}
          value={draft.scopeName}
          error={errors["report-name"]}
          {...(draft.scopeId
            ? { help: "기존 품목을 고르면 이름과 용도는 바꿀 수 없어요." }
            : {})}
          onChange={(e) => setDraft({ ...draft, scopeName: e.target.value })}
        />
        <SelectField
          id="report-usage"
          label="사용 용도"
          disabled={!!draft.scopeId}
          value={draft.usage}
          onChange={(e) => setDraft({ ...draft, usage: e.target.value })}
        >
          {Object.entries(usages).map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextField
          id="report-date"
          label="표시판을 실제 확인한 날짜"
          type="date"
          aria-required="true"
          max={today()}
          value={draft.observedOn}
          error={errors["report-date"]}
          onChange={(e) => setDraft({ ...draft, observedOn: e.target.value })}
        />
        {draft.claims.map((claim, index) => (
          <ClaimEditor
            key={index}
            id={`claim-${index}`}
            value={claim}
            ingredients={ingredients}
            countries={catalogs.data.countries}
            taken={draft.claims
              .filter((_, i) => i !== index)
              .map((item) => item.ingredientId)
              .filter(Boolean)}
            errors={claimErrors(errors, index)}
            onChange={(value) =>
              setDraft({
                ...draft,
                claims: draft.claims.map((item, i) =>
                  i === index ? value : item,
                ),
              })
            }
            {...(draft.claims.length > 1
              ? {
                  onRemove: () => {
                    focusAfterClaims.current = "report-add-claim";
                    setDraft({
                      ...draft,
                      claims: draft.claims.filter((_, i) => i !== index),
                    });
                  },
                }
              : {})}
          />
        ))}
        <button
          type="button"
          id="report-add-claim"
          className="wide-button"
          disabled={draft.claims.length >= 2}
          aria-describedby="report-add-claim-help"
          onClick={() => {
            focusAfterClaims.current = `claim-${draft.claims.length}-ingredient`;
            setDraft({ ...draft, claims: [...draft.claims, emptyClaim] });
          }}
        >
          식재료 추가
        </button>
        <p className="field-help" id="report-add-claim-help">
          식재료는 두 가지까지 적을 수 있어요.
        </p>
        <PhotoUpload
          inputId={photoInput}
          title="원산지 표시판 사진"
          help="10MB 이하의 JPEG나 PNG 사진을 올려 주세요. 가로세로는 각각 8192픽셀, 전체는 2천만 픽셀까지 가능해요. 얼굴이나 개인 연락처는 보이지 않게 찍어 주세요."
          max={5}
          ids={draft.mediaIds}
          error={errors[photoInput]}
          onBusyChange={setUploading}
          onChange={(mediaIds) =>
            setDraft((current) => ({ ...current, mediaIds }))
          }
        />
        <label className="check-line">
          <input
            type="checkbox"
            id="report-consent"
            aria-required="true"
            aria-invalid={errors["report-consent"] ? true : undefined}
            aria-describedby={
              errors["report-consent"] ? "report-consent-error" : undefined
            }
            checked={draft.publicationConsent ?? false}
            onChange={(e) =>
              setDraft({ ...draft, publicationConsent: e.target.checked })
            }
          />
          제보 내용과 사진을 검수한 뒤 국산김치맵에 공개하는 데 동의해요. 사진은
          제가 제출할 권한이 있어요.
        </label>
        {errors["report-consent"] && (
          <p className="field-error" id="report-consent-error">
            {errors["report-consent"]}
          </p>
        )}
      </fieldset>
      {Object.keys(errors).length > 0 && (
        <Notice tone="error" role="alert">
          아직 채우지 않은 칸이 있어요. 표시된 칸을 확인하고 다시 제출해 주세요.
        </Notice>
      )}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <button type="submit" disabled={busy || uploading}>
        {busy ? "제보 저장 중…" : existing ? "고친 내용 제출" : "제보 제출"}
      </button>
    </form>
  );
}
