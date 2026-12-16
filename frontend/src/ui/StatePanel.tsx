import type { ReactNode } from "react";
import brandLogo from "./brand-logo.svg";

// 로고 그림의 왼쪽이 마스코트 아삭이다. 따로 내보낸 그림이 없어 그 부분만 잘라 쓴다.
export function Mascot() {
  return (
    <span className="mascot" aria-hidden="true">
      <img src={brandLogo} alt="" />
    </span>
  );
}

export function StatePanel({
  title,
  description,
  role,
  children,
}: {
  title: string;
  description?: string;
  role?: "alert" | "status";
  children?: ReactNode;
}) {
  return (
    <div className="state-panel" role={role}>
      <Mascot />
      <h2 className="state-title">{title}</h2>
      {description && <p className="state-description">{description}</p>}
      {children && <div className="state-actions">{children}</div>}
    </div>
  );
}
