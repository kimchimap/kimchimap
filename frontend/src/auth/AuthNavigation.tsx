import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import {
  connectSession,
  logout,
  restoreSession,
  sessionSnapshot,
  subscribeSession,
} from "./session";
import { SkeletonWord } from "../ui/Skeleton";

export function AuthNavigation() {
  const client = useQueryClient();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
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
  return (
    <nav aria-label="회원 메뉴">
      {signingOut ? (
        <span role="status">로그아웃 중…</span>
      ) : session.status === "authenticated" ? (
        <>
          <Link to="/account">계정 관리</Link>
          <Link to="/reports">내 제보</Link>
          <Link to="/information-reports">내 신고</Link>
          {session.member?.role === "ADMIN" && (
            <details className="admin-menu">
              <summary>관리</summary>
              <div>
                <Link to="/admin/reports">제보 검수</Link>
                <Link to="/admin/information-reports">오류 신고</Link>
                <Link to="/admin/ingestion">수집 관리</Link>
                <Link to="/admin/origins">원산지 정정</Link>
                <Link to="/admin/designations">지정 정보</Link>
                <Link to="/admin/matches">업소 매칭</Link>
              </div>
            </details>
          )}
          <button onClick={() => void signOut()}>로그아웃</button>
        </>
      ) : session.status === "loading" || session.status === "unknown" ? (
        <SkeletonWord />
      ) : (
        <Link to="/login">로그인</Link>
      )}
      {error && (
        <div role="alert">
          {error}
          <button disabled={signingOut} onClick={() => void signOut()}>
            로그아웃 다시 시도
          </button>
        </div>
      )}
    </nav>
  );
}
