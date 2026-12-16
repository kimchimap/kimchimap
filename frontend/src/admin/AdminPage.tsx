import { useCallback, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { MemberGate } from "../auth/MemberGate";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { Toast } from "../ui/Toast";
import { useMediaQuery } from "../ui/useMediaQuery";
import type { SubmitFailure } from "./errors";
import { wideAdmin } from "./navigation";
import { ToastContext, type ToastContent } from "./toast";
import "./admin.css";

type BackLink = { to: string; label: string };

// back은 좁은 화면에서만 보인다. 상세를 열면 그 목록으로, 아니면 관리 홈으로 돌아간다.
export function AdminPage({
  title,
  description,
  back = { to: "/admin", label: "관리 홈으로 돌아가기" },
  children,
}: {
  title: string;
  description?: string;
  back?: BackLink | undefined;
  children: ReactNode;
}) {
  const [toast, setToast] = useState<ToastContent | null>(null);
  const wide = useMediaQuery(wideAdmin);
  const navigate = useNavigate();
  const show = useCallback((next: ToastContent) => setToast(next), []);
  const action = toast?.action;
  return (
    <main id="main-content" className="admin-page">
      {!wide && title !== "관리 홈" && (
        <Link className="back-link" to={back.to}>
          {back.label}
        </Link>
      )}
      <h1>{title}</h1>
      {description && <p className="admin-lead">{description}</p>}
      <MemberGate admin>
        <ToastContext.Provider value={show}>{children}</ToastContext.Provider>
      </MemberGate>
      {toast && (
        <Toast
          message={toast.message}
          {...(action
            ? {
                actionLabel: action.label,
                onAction: () => {
                  setToast(null);
                  void navigate(action.to);
                },
              }
            : {})}
          onClose={() => setToast(null)}
        />
      )}
    </main>
  );
}

// 넓은 화면은 목록과 상세를 나란히, 좁은 화면은 한 번에 하나만 보여 준다.
export function AdminSplit({
  list,
  detail,
  selected,
  layout,
}: {
  list: ReactNode;
  detail: ReactNode;
  selected: boolean;
  layout?: "even" | "wide-list";
}) {
  const wide = useMediaQuery(wideAdmin);
  return (
    <div
      className={
        wide ? `admin-split${layout ? ` is-${layout}` : ""}` : undefined
      }
    >
      {(wide || !selected) && <div className="admin-list">{list}</div>}
      {(wide || selected) && <div className="admin-detail">{detail}</div>}
    </div>
  );
}

// 관리자 화면의 빈 상태와 실패는 그림 없이 옅은 면에 글과 단추만 둔다.
export function AdminState({
  title,
  description,
  onRetry,
  inline = false,
}: {
  title: string;
  description?: string;
  onRetry?: () => void;
  inline?: boolean;
}) {
  return (
    <div
      className={`admin-state${inline ? " is-inline" : ""}`}
      role={onRetry ? "alert" : undefined}
    >
      <p className="admin-state-title">{title}</p>
      {description && <p>{description}</p>}
      {onRetry && (
        <button type="button" className="primary-button" onClick={onRetry}>
          다시 시도
        </button>
      )}
    </div>
  );
}

export function LoadFailure({
  title,
  onRetry,
  inline,
}: {
  title: string;
  onRetry: () => void;
  inline?: boolean;
}) {
  return (
    <AdminState
      title={title}
      description="잠시 후 다시 시도해 주세요."
      onRetry={onRetry}
      {...(inline ? { inline } : {})}
    />
  );
}

// 더 보기 단추. 더 불러오다 실패하면 받은 목록은 두고 그 자리에서만 다시 시도한다.
export function MoreRows({
  query,
  failure,
  label = "더 보기",
}: {
  query: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    isFetchNextPageError: boolean;
    fetchNextPage: () => unknown;
  };
  failure: string;
  label?: string;
}) {
  if (query.isFetchingNextPage)
    return <Skeleton shape="more" label="더 불러오고 있어요." />;
  if (query.isFetchNextPageError)
    return (
      <LoadFailure
        inline
        title={failure}
        onRetry={() => void query.fetchNextPage()}
      />
    );
  return query.hasNextPage ? (
    <button
      type="button"
      className="more-button wide-button"
      onClick={() => void query.fetchNextPage()}
    >
      {label}
    </button>
  ) : null;
}

// 제출 단추 줄. 입력 오류와 서버 오류를 단추 바로 위에 알리고, 409면 다시 확인 단추를 눈에 띄게 바꾼다.
export function FormActions({
  label,
  busyLabel,
  busy,
  verb,
  invalid,
  failure,
  onReload,
  children,
}: {
  label: string;
  busyLabel: string;
  busy: boolean;
  verb: string;
  invalid: boolean;
  failure: SubmitFailure | null;
  onReload?: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      {invalid ? (
        <Notice tone="error" role="alert">
          {verb}하지 못했어요. 빨갛게 표시한 곳을 확인해 주세요.
        </Notice>
      ) : (
        failure && (
          <Notice tone="error" role="alert">
            {failure.message}
          </Notice>
        )
      )}
      <div className="form-actions">
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? busyLabel : label}
        </button>
        {onReload && (
          <button
            type="button"
            className={failure?.conflict ? "button" : "text-button"}
            onClick={onReload}
          >
            최신 내용 다시 확인
          </button>
        )}
        {children}
      </div>
    </>
  );
}
