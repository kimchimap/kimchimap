import { statusKind } from "./status";

export function StatusBadge({ code }: { code: string | undefined }) {
  const kind = statusKind(code);
  return (
    <span className={`status-badge is-${kind.tone}`}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path fillRule="evenodd" d={kind.icon} />
      </svg>
      {kind.label}
    </span>
  );
}
