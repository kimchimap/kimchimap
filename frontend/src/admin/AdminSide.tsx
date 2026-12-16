import { Link, useLocation } from "react-router";
import { useSignOut } from "../auth/sessionHooks";
import brandLogo from "../ui/brand-logo.svg";
import { adminLinks, isCurrentAdminLink } from "./navigation";
import { useOverview } from "./overview";
import "./admin.css";

// 넓은 화면의 관리자 옆 메뉴. 공개 머리글과 바닥글 자리를 대신한다.
export function AdminSide() {
  const { pathname } = useLocation();
  const overview = useOverview();
  const { signOut, signingOut, error } = useSignOut();
  return (
    <aside className="admin-side">
      <div className="admin-brand">
        <Link to="/admin" className="brand">
          <img src={brandLogo} alt="국산김치맵" width="107" height="30" />
        </Link>
        <span className="admin-tag">관리</span>
      </div>
      <nav aria-label="관리 메뉴">
        {adminLinks.map((link) => {
          const count = overview.data ? link.count?.(overview.data) : 0;
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={
                isCurrentAdminLink(pathname, link.to) ? "page" : undefined
              }
            >
              {link.label}
              {count ? (
                <span className="admin-count">
                  <span className="sr-only"> 대기 </span>
                  {count}
                  <span className="sr-only">건</span>
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
      <div className="admin-side-foot">
        <Link to="/">지도로 돌아가기</Link>
        <button
          type="button"
          disabled={signingOut}
          onClick={() => void signOut()}
        >
          {signingOut ? "로그아웃 중…" : "로그아웃"}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </aside>
  );
}
