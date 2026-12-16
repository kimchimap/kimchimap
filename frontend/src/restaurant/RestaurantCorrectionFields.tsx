import { CheckField } from "../admin/fields";
import { SelectField, TextField } from "../ui/Field";
import type { RestaurantCorrection } from "./admin-api";

export function RestaurantCorrectionFields({
  value,
  onChange,
  errors,
}: {
  value: RestaurantCorrection;
  onChange: (next: RestaurantCorrection) => void;
  errors: Record<string, string>;
}) {
  function coordinate(field: "latitude" | "longitude", input: string) {
    const next = { ...value };
    if (input === "") delete next[field];
    else next[field] = Number(input);
    onChange(next);
  }
  return (
    <>
      <TextField
        id="correction-name"
        label="가게 이름"
        maxLength={200}
        value={value.name}
        error={errors["correction-name"]}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
      <TextField
        id="correction-address"
        label="가게 주소"
        maxLength={2000}
        value={value.address}
        error={errors["correction-address"]}
        onChange={(event) =>
          onChange({ ...value, address: event.target.value })
        }
      />
      <SelectField
        id="correction-status"
        label="영업 상태"
        value={value.businessStatus}
        help="폐업으로 바꾸면 공개 상세에서 빠져요. 원산지 근거와 변경 이력은 그대로 남아요."
        onChange={(event) =>
          onChange({ ...value, businessStatus: event.target.value })
        }
      >
        <option value="OPEN">영업 중</option>
        <option value="CLOSED">폐업</option>
        <option value="UNKNOWN">미확인</option>
      </SelectField>
      <div className="field-row">
        <TextField
          id="correction-latitude"
          label="위도"
          type="number"
          step="any"
          value={value.latitude ?? ""}
          error={errors["correction-latitude"]}
          onChange={(event) => coordinate("latitude", event.target.value)}
        />
        <TextField
          id="correction-longitude"
          label="경도"
          type="number"
          step="any"
          value={value.longitude ?? ""}
          error={errors["correction-longitude"]}
          onChange={(event) => coordinate("longitude", event.target.value)}
        />
      </div>
      <p className="field-help">
        좌표를 바꿀 때는 위도와 경도를 함께 확인해 주세요.
      </p>
      <CheckField
        id="correction-location-reviewed"
        checked={value.locationReviewed ?? false}
        error={errors["correction-location-reviewed"]}
        onChange={(checked) =>
          onChange({ ...value, locationReviewed: checked })
        }
      >
        이름, 주소, 위치가 같은 가게의 정보인지 확인했어요. (필수)
      </CheckField>
      <TextField
        id="correction-phone"
        label="공개할 가게 전화번호"
        type="tel"
        maxLength={64}
        value={value.phone ?? ""}
        help="비워 두면 공개된 전화번호가 지워져요."
        onChange={(event) => onChange({ ...value, phone: event.target.value })}
      />
      <CheckField
        id="correction-phone-reviewed"
        checked={value.businessPhoneReviewed ?? false}
        error={errors["correction-phone-reviewed"]}
        onChange={(checked) =>
          onChange({ ...value, businessPhoneReviewed: checked })
        }
      >
        개인 연락처가 아니라 공개해도 되는 가게 전화번호인지 확인했어요.
        {value.phone?.trim() ? " (필수)" : " (전화번호를 적었을 때 필수)"}
      </CheckField>
    </>
  );
}
