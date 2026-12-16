import { Fragment, type ReactNode } from "react";
import { formatDayTime } from "../ui/dates";

// 선택지가 두세 개이고 고른 값에 따라 아래 칸이 달라질 때 쓰는 고르기 단추.
export function ChoiceGroup({
  name,
  legend,
  options,
  value,
  onChange,
  error,
  stacked = false,
  hideLegend = false,
}: {
  name: string;
  legend: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  stacked?: boolean;
  hideLegend?: boolean;
}) {
  return (
    <fieldset
      className={`choice-group${stacked ? " is-stacked" : ""}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${name}-error` : undefined}
    >
      <legend className={hideLegend ? "sr-only" : undefined}>{legend}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
      {error && (
        <p className="field-error" id={`${name}-error`}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function CheckField({
  id,
  checked,
  onChange,
  error,
  disabled,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string | undefined;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <label className="check-line">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{children}</span>
      </label>
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </>
  );
}

export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function HistoryLine({
  when,
  badge,
  children,
}: {
  when: string | undefined;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li>
      <p className="history-meta">
        {badge}
        {when && <time dateTime={when}>{formatDayTime(when)}</time>}
        <span>관리자</span>
      </p>
      {children}
    </li>
  );
}
