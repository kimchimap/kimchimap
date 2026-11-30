import { searchEvidenceNames } from "../origin/evidence";
import type { Filters } from "./types";
import { choices, filterFor } from "./kimchi-filters";
export function OriginFilters({
  value,
  onApply,
}: {
  value: Filters;
  onApply: (value: Filters) => void;
}) {
  const selected =
    value.groups?.[0]?.ingredients?.map((item) => item.ingredientId) ?? [];
  return (
    <fieldset className="kimchi-filters">
      <legend>김치 원산지 필터</legend>
      {choices.map((choice) => (
        <button
          key={choice.name}
          type="button"
          aria-pressed={
            choice.ingredients.length === selected.length &&
            choice.ingredients.every((id) => selected.includes(id))
          }
          onClick={() =>
            onApply({ ...value, ...filterFor(choice.ingredients) })
          }
        >
          {choice.name}
        </button>
      ))}
      <label>
        근거 종류
        <select
          value={value.evidenceKinds?.[0] ?? ""}
          onChange={(event) => {
            const kind = event.target.value;
            const evidenceKinds = (
              Object.keys(
                searchEvidenceNames,
              ) as (keyof typeof searchEvidenceNames)[]
            ).filter((key) => key === kind);
            onApply({ ...value, evidenceKinds });
          }}
        >
          <option value="">전체 근거</option>
          {Object.entries(searchEvidenceNames).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        관찰일
        <select
          value={value.maxAgeDays ?? ""}
          onChange={(event) => {
            const next = { ...value };
            if (event.target.value)
              next.maxAgeDays = Number(event.target.value);
            else delete next.maxAgeDays;
            onApply(next);
          }}
        >
          <option value="">전체 기간</option>
          {[30, 90, 365].map((days) => (
            <option key={days} value={days}>
              최근 {days}일
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
