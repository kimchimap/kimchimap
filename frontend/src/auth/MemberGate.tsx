import { useSyncExternalStore, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { rememberReturnPath } from "./returnPath";
import { retrySession, sessionSnapshot, subscribeSession } from "./session";
import { Skeleton } from "../ui/Skeleton";
import { StatePanel } from "../ui/StatePanel";

export function MemberGate({
  admin = false,
  signedOutTitle = "로그인한 뒤 이용해 주세요",
  signedOut,
  children,
}: {
  admin?: boolean;
  signedOutTitle?: string;
  /** 로그인 안내 대신 보여 줄 화면. 본문 틀까지 스스로 그린다. */
  signedOut?: ReactNode;
  children: ReactNode;
}) {
  const { pathname, search } = useLocation();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  if (signedOut) {
    if (session.status === "authenticated") return children;
    if (session.status === "anonymous" || session.status === "expired")
      return signedOut;
    return (
      <main id="main-content">
        <MemberGate>{null}</MemberGate>
      </main>
    );
  }
  if (session.status === "loading" || session.status === "unknown")
    return <Skeleton shape="list" label="로그인을 확인하고 있어요." />;
  if (session.status === "unavailable")
    return (
      <StatePanel
        role="alert"
        title="로그인됐는지 확인하지 못했어요"
        description="잠시 후 다시 시도해 주세요."
      >
        <button type="button" onClick={() => void retrySession()}>
          다시 시도
        </button>
      </StatePanel>
    );
  if (session.status !== "authenticated")
    return (
      <StatePanel title={signedOutTitle}>
        {admin ? (
          <Link className="primary-button" to="/admin/login" state={pathname}>
            관리자 로그인
          </Link>
        ) : (
          <Link
            className="primary-button"
            to="/login"
            onClick={() => rememberReturnPath(pathname + search)}
          >
            로그인
          </Link>
        )}
      </StatePanel>
    );
  if (admin && session.member.role !== "ADMIN")
    return <p role="alert">관리자만 볼 수 있어요.</p>;
  return children;
}
