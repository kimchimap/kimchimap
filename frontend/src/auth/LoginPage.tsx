import { useEffect, useSyncExternalStore } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { KakaoButton } from "./KakaoButton";
import { takeReturnPath } from "./returnPath";
import { restoreSession, sessionSnapshot, subscribeSession } from "./session";
import { StatePanel } from "../ui/StatePanel";

export function LoginPage() {
  const [parameters] = useSearchParams();
  return (
    <main id="main-content">
      <h1>국산김치맵 로그인</h1>
      <p>
        카카오로 로그인하면 국산 김치를 쓰는 가게를 지도에서 찾고, 좋아요를
        누르고, 원산지를 제보할 수 있어요.
      </p>
      {parameters.has("error") && (
        <p role="alert">로그인하지 못했어요. 다시 시도해 주세요.</p>
      )}
      <KakaoButton>카카오로 로그인</KakaoButton>
      <Link to="/">국산김치맵 소개 보기</Link>
    </main>
  );
}

export function AuthCompletePage() {
  const navigate = useNavigate();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  useEffect(() => {
    void restoreSession();
  }, []);
  useEffect(() => {
    if (session.status !== "authenticated") return;
    // 가입을 마치지 않았으면 돌아갈 화면은 프로필 등록 뒤에 쓴다.
    void navigate(
      session.member.registered === false
        ? "/signup"
        : (takeReturnPath() ?? "/"),
      { replace: true },
    );
  }, [session, navigate]);
  const failed = ["anonymous", "expired", "unavailable"].includes(
    session.status,
  );
  return (
    <main id="main-content">
      <h1>로그인 확인</h1>
      {failed ? (
        <StatePanel
          role="status"
          title="로그인됐는지 확인하지 못했어요"
          description="다시 로그인해 주세요."
        >
          <Link className="primary-button" to="/login">
            로그인으로 돌아가기
          </Link>
        </StatePanel>
      ) : (
        <StatePanel role="status" title="로그인하고 있어요" />
      )}
    </main>
  );
}
