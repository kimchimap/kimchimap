import type { ReactNode } from "react";

export function Notice({
  tone = "info",
  role,
  id,
  children,
}: {
  tone?: "info" | "warn" | "error";
  role?: "alert" | "status";
  id?: string;
  children: ReactNode;
}) {
  return (
    <div className={`notice is-${tone}`} role={role} id={id}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM9 5h2v6.2H9zm0 7.8h2V15H9z"
        />
      </svg>
      <div>{children}</div>
    </div>
  );
}
