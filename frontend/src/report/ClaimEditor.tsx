import { IngredientIcon } from "../origin/IngredientIcon";
import { SelectField, TextAreaField } from "../ui/Field";
import { type Claim, type Country, type Ingredient } from "./api";
import { classificationLabels } from "./labels";

export type ClaimErrors = {
  ingredient?: string;
  country?: string;
  mixed?: string;
  expression?: string;
};

export function ClaimEditor({
  id,
  value,
  ingredients,
  countries,
  taken = [],
  errors = {},
  onChange,
  onRemove,
}: {
  id: string;
  value: Claim;
  ingredients: Ingredient[];
  countries: Country[];
  taken?: string[];
  errors?: ClaimErrors;
  onChange: (value: Claim) => void;
  onRemove?: () => void;
}) {
  const selected = value.components.map(
    (part) => part.countryCode ?? "UNSPECIFIED",
  );
  function setCountries(codes: string[]) {
    onChange({
      ...value,
      components: codes.map((code) =>
        code === "UNSPECIFIED"
          ? { kind: "IMPORTED_UNSPECIFIED" }
          : {
              kind: code === "KR" ? "DOMESTIC" : "IMPORTED_SPECIFIED",
              countryCode: code,
            },
      ),
    });
  }
  return (
    <fieldset className="claim-group">
      <legend>
        <IngredientIcon id={value.ingredientId} />
        식재료 원산지
      </legend>
      {onRemove && (
        <button type="button" className="text-button" onClick={onRemove}>
          삭제
        </button>
      )}
      <SelectField
        id={`${id}-ingredient`}
        label="식재료"
        aria-required="true"
        value={value.ingredientId}
        error={errors.ingredient}
        onChange={(e) => onChange({ ...value, ingredientId: e.target.value })}
      >
        <option value="">선택해 주세요</option>
        {ingredients
          .filter((item) => item.id)
          .map((item) => (
            <option
              key={item.id}
              value={item.id}
              disabled={taken.includes(item.id!)}
            >
              {item.name}
            </option>
          ))}
      </SelectField>
      <SelectField
        id={`${id}-kind`}
        label="원산지 구분"
        value={value.classification}
        onChange={(e) =>
          onChange({
            ...value,
            classification: e.target.value,
            components:
              e.target.value === "DOMESTIC"
                ? [{ kind: "DOMESTIC", countryCode: "KR" }]
                : e.target.value === "IMPORTED_UNSPECIFIED"
                  ? [{ kind: "IMPORTED_UNSPECIFIED" }]
                  : [],
          })
        }
      >
        {Object.entries(classificationLabels).map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </SelectField>
      {value.classification === "IMPORTED_SPECIFIED" && (
        <SelectField
          id={`${id}-country`}
          label="표시된 국가"
          aria-required="true"
          value={selected[0] ?? ""}
          error={errors.country}
          onChange={(e) => setCountries(e.target.value ? [e.target.value] : [])}
        >
          <option value="">선택해 주세요</option>
          {countries
            .filter((item) => item.code && item.code !== "KR")
            .map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
        </SelectField>
      )}
      {value.classification === "MIXED" && (
        <fieldset
          className="choice-list"
          aria-describedby={`${id}-mixed-help ${id}-mixed-note`}
        >
          <legend>표시된 혼합 원산지</legend>
          <p
            id={`${id}-mixed-help`}
            className={errors.mixed ? "field-error" : "field-help"}
          >
            두 개 이상 골라 주세요.
          </p>
          {[
            ...countries.filter((item) => item.code),
            { code: "UNSPECIFIED", name: "수입산, 국가 미표기" },
          ].map((item, index) => (
            <label key={item.code}>
              <input
                type="checkbox"
                id={index === 0 ? `${id}-mixed` : undefined}
                checked={selected.includes(item.code!)}
                aria-invalid={errors.mixed ? true : undefined}
                onChange={(e) =>
                  setCountries(
                    e.target.checked
                      ? [...selected, item.code!]
                      : selected.filter((code) => code !== item.code),
                  )
                }
              />
              {item.name}
            </label>
          ))}
          <p className="field-help" id={`${id}-mixed-note`}>
            섞인 비율은 짐작해서 적지 마세요. 표시판에 비율이 있으면 아래 원문에
            그대로 적어 주세요.
          </p>
        </fieldset>
      )}
      <TextAreaField
        id={`${id}-expression`}
        label="표시판 원문"
        aria-required="true"
        maxLength={1000}
        value={value.originalExpression}
        error={errors.expression}
        onChange={(e) =>
          onChange({ ...value, originalExpression: e.target.value })
        }
      />
    </fieldset>
  );
}
