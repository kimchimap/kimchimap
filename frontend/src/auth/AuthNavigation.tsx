import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation } from "react-router";
import {
  connectSession,
  logout,
  restoreSession,
  sessionSnapshot,
  subscribeSession,
} from "./session";
import { SkeletonWord } from "../ui/Skeleton";
import { useMediaQuery } from "../ui/useMediaQuery";

export function AuthNavigation() {
  const client = useQueryClient();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const compact = useMediaQuery("(max-width: 640px)");
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    const disconnect = connectSession(() => {
      void client.cancelQueries({ queryKey: ["private"] });
      client.removeQueries({ queryKey: ["private"] });
    });
    void restoreSession();
    return disconnect;
  }, [client]);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    try {
      await logout();
    } catch {
      setError(
        "이 기기에서는 로그아웃했지만 서버에서도 로그아웃됐는지 확인하지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      setSigningOut(false);
    }
  }
  const likes = <Link to="/likes">좋아요</Link>;
  const account = (
    <>
      <Link to="/account">계정 관리</Link>
      <Link to="/reports">내 제보</Link>
      <Link to="/information-reports">내 신고</Link>
    </>
  );
  const rest = (
    <>
      {session.member?.role === "ADMIN" && (
        <details className="admin-menu">
          <summary>관리</summary>
          <div>
            <Link to="/admin/reports">제보 검수</Link>
            <Link to="/admin/information-reports">오류 신고</Link>
            <Link to="/admin/ingestion">수집 관리</Link>
            <Link to="/admin/origins">원산지 정정</Link>
            <Link to="/admin/designations">지정 정보</Link>
            <Link to="/admin/matches">가게 매칭</Link>
          </div>
        </details>
      )}
      <button type="button" className="sign-out" onClick={() => void signOut()}>
        로그아웃
      </button>
    </>
  );
  return (
    <nav aria-label="회원 메뉴">
      {signingOut ? (
        <>
          {likes}
          <span role="status">로그아웃 중…</span>
        </>
      ) : session.status === "authenticated" ? (
        compact ? (
          <MemberMenu>
            {account}
            {likes}
            {rest}
          </MemberMenu>
        ) : (
          <>
            {likes}
            {account}
            {rest}
          </>
        )
      ) : (
        <>
          {likes}
          {session.status === "loading" || session.status === "unknown" ? (
            <SkeletonWord />
          ) : (
            <Link to="/login">로그인</Link>
          )}
        </>
      )}
      {error && (
        <div role="alert">
          {error}
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void signOut()}
          >
            로그아웃 다시 시도
          </button>
        </div>
      )}
    </nav>
  );
}

// 좁은 화면에서는 회원 메뉴를 단추 하나로 접는다. 다른 화면으로 가면 닫힌다.
function MemberMenu({ children }: { children: ReactNode }) {
  const id = useId();
  const location = useLocation();
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === location.key;
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpenedAt(null);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      className="member-menu"
      ref={root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpenedAt(null);
        toggle.current?.focus();
      }}
      onBlur={(event) => {
        // 초점이 메뉴 밖의 다른 곳으로 옮겨 갔을 때만 닫는다. 누르기는 pointerdown이 맡는다.
        if (
          open &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpenedAt(null);
      }}
    >
      <button
        type="button"
        ref={toggle}
        className="menu-toggle"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpenedAt(open ? null : location.key)}
      >
        메뉴
        <svg viewBox="0 0 12 8" aria-hidden="true">
          <path d="m1 1 5 5 5-5" />
        </svg>
      </button>
      <div id={id} className="member-menu-panel" hidden={!open}>
        {children}
      </div>
    </div>
  );
}
