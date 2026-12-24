import { useSyncExternalStore } from "react";
import { Navigate, useNavigate } from "react-router";
import { MemberGate } from "../auth/MemberGate";
import { takeReturnPath } from "../auth/returnPath";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { ProfileForm } from "./ProfileForm";

// 처음 로그인한 회원은 여기서 닉네임을 정해야 가입이 끝난다.
export function SignupPage() {
  const navigate = useNavigate();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  if (session.status === "anonymous" || session.status === "expired")
    return <Navigate to="/login" replace />;
  if (session.status === "authenticated" && session.member.registered !== false)
    return <Navigate to="/" replace />;
  return (
    <main id="main-content" className="profile-page">
      <h1>프로필 등록</h1>
      <MemberGate>
        <p>
          닉네임과 프로필 사진을 정하면 가입이 끝나요. 닉네임은 랭킹과 내가
          제보한 가게 정보에 보여요.
        </p>
        <ProfileForm
          mode="signup"
          onSaved={() =>
            void navigate(takeReturnPath() ?? "/", { replace: true })
          }
        />
      </MemberGate>
    </main>
  );
}

export function ProfileEditPage() {
  const navigate = useNavigate();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  return (
    <main id="main-content" className="profile-page">
      <h1>프로필 수정</h1>
      <MemberGate signedOutTitle="로그인한 뒤 프로필을 고칠 수 있어요">
        <p>닉네임은 랭킹과 내가 제보한 가게 정보에 보여요.</p>
        <ProfileForm
          mode="edit"
          nickname={session.member?.nickname}
          avatarMediaId={session.member?.avatarMediaId}
          onSaved={() => void navigate("/mypage")}
        />
      </MemberGate>
    </main>
  );
}
