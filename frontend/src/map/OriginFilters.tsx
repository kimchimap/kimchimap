import type { CSSProperties, ReactNode } from "react";
import { searchEvidenceNames } from "../origin/evidence";
import type { Filters } from "./types";
import { choices, filterFor } from "./kimchi-filters";
export function OriginFilters({
  value,
  onApply,
  children,
}: {
  value: Filters;
  onApply: (value: Filters) => void;
  children?: ReactNode;
}) {
  const selected =
    value.groups?.[0]?.ingredients?.map((item) => item.ingredientId) ?? [];
  const selectedIndex = choices.findIndex(
    (choice) =>
      choice.ingredients.length === selected.length &&
      choice.ingredients.every((id) => selected.includes(id)),
  );
  const kind = value.evidenceKinds?.[0];
  const applied = [
    ...(kind ? [searchEvidenceNames[kind]] : []),
    ...(value.maxAgeDays ? [`최근 ${value.maxAgeDays}일`] : []),
  ];
  return (
    <fieldset className="kimchi-filters">
      <legend className="sr-only">김치 원산지 필터</legend>
      <div
        className="segments"
        style={
          {
            "--selected": selectedIndex,
            "--count": choices.length,
          } as CSSProperties
        }
      >
        {choices.map((choice, index) => (
          <button
            key={choice.name}
            type="button"
            aria-pressed={index === selectedIndex}
            onClick={() =>
              onApply({ ...value, ...filterFor(choice.ingredients) })
            }
          >
            {choice.name}
          </button>
        ))}
      </div>
      <details className="more-filters">
        <summary>
          {applied.length ? `세부 조건: ${applied.join(", ")}` : "세부 조건"}
        </summary>
        <div>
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
          {children}
        </div>
      </details>
    </fieldset>
  );
}
