import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Link, useLocation } from "react-router";
import { adminLinks } from "../admin/navigation";
import { sessionSnapshot, subscribeSession } from "./session";
import { useSignOut } from "./sessionHooks";
import { SkeletonWord } from "../ui/Skeleton";
import { useMediaQuery } from "../ui/useMediaQuery";

export function AuthNavigation() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const compact = useMediaQuery("(max-width: 640px)");
  const { signOut, signingOut, error } = useSignOut();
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
      {session.member?.role === "ADMIN" &&
        (compact ? (
          <details className="admin-menu">
            <summary>관리</summary>
            <div>
              {adminLinks.map((link) => (
                <Link key={link.to} to={link.to}>
                  {link.label}
                </Link>
              ))}
            </div>
          </details>
        ) : (
          <Link to="/admin">관리</Link>
        ))}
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
