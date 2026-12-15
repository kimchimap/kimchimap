import { useSyncExternalStore } from "react";
import { Link } from "react-router";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { PhotoUpload } from "./PhotoUpload";
import { Skeleton } from "../ui/Skeleton";

export function PhotoUploadPage() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  return (
    <main id="main-content">
      <h1>원산지 증빙 사진 첨부</h1>
      {session.status === "authenticated" ? (
        <PhotoUpload />
      ) : session.status === "loading" || session.status === "unknown" ? (
        <Skeleton shape="form" label="로그인을 확인하고 있어요." />
      ) : (
        <p>
          사진을 첨부하려면 <Link to="/login">로그인</Link>해 주세요.
        </p>
      )}
      <p>제보에 쓰지 않은 사진은 24시간 뒤 정리 대상이 돼요.</p>
    </main>
  );
}
