import { useState, useSyncExternalStore } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { MemberGate } from "./MemberGate";
import {
  logout,
  sessionSnapshot,
  subscribeSession,
  withdrawAccount,
} from "./session";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { Notice } from "../ui/Notice";
import { StatePanel } from "../ui/StatePanel";

type Action = "logout-all" | "withdraw";
export function AccountPage() {
  const [completed, setCompleted] = useState<Action | null>(null);
  return (
    <main id="main-content">
      <h1>계정 관리</h1>
      {completed ? (
        <StatePanel
          role="status"
          title={
            completed === "withdraw"
              ? "탈퇴했어요"
              : "모든 기기에서 로그아웃했어요"
          }
        >
          <Link className="button" to="/">
            지도로 돌아가기
          </Link>
        </StatePanel>
      ) : (
        <MemberGate>
          <AccountControls onComplete={setCompleted} />
        </MemberGate>
      )}
    </main>
  );
}
function AccountControls({
  onComplete,
}: {
  onComplete: (action: Action) => void;
}) {
  const administrator =
    useSyncExternalStore(subscribeSession, sessionSnapshot).member?.role ===
    "ADMIN";
  const [confirmed, setConfirmed] = useState(false);
  const [asking, setAsking] = useState<Action | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState("");
  async function perform(action: Action) {
    setAsking(null);
    if (pending || (action === "withdraw" && !confirmed)) return;
    setPending(action);
    setError("");
    try {
      if (action === "withdraw") await withdrawAccount();
      else await logout(true);
      onComplete(action);
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 401
          ? "로그인이 만료됐어요. 다시 로그인해서 계정 상태를 확인해 주세요."
          : "처리됐는지 확인하지 못했어요. 아직 끝나지 않았을 수 있으니 다시 시도하거나, 다시 로그인해서 확인해 주세요.",
      );
    } finally {
      setPending(null);
    }
  }
  return (
    <div className="account-controls">
      <section>
        <h2>로그인 기기 관리</h2>
        <p>지금 쓰는 기기를 포함해 모든 기기에서 로그아웃해요.</p>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => setAsking("logout-all")}
        >
          {pending === "logout-all" ? "로그아웃 중…" : "모든 기기에서 로그아웃"}
        </button>
      </section>
      <section>
        <h2>회원 탈퇴</h2>
        {administrator ? (
          <p>
            관리자 계정은 여기서 탈퇴할 수 없어요. 더 쓰지 않으면 서버에서
            계정을 정지해 주세요.
          </p>
        ) : (
          <>
            {" "}
            <p>
              탈퇴하면 모든 기기에서 로그아웃되고 이 계정으로 다시 로그인할 수
              없어요. 지금까지 남긴 제보와 공개된 원산지 근거, 검수 이력은 바로
              삭제되지 않아요.
            </p>
            <p className="field-help">
              아직 개발 중인 서비스예요. 자료를 얼마나 보관할지, 삭제는 어떻게
              요청할지는 출시 전에 정할게요.
            </p>
            <label className="check-line">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={pending !== null}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              계정을 더 이상 쓸 수 없고, 기존 근거와 검수 이력은 남는다는 걸
              확인했어요.
            </label>
            <button
              type="button"
              disabled={!confirmed || pending !== null}
              onClick={() => setAsking("withdraw")}
            >
              {pending === "withdraw" ? "탈퇴 처리 중…" : "회원 탈퇴"}
            </button>
          </>
        )}
      </section>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <ConfirmDialog
        open={asking === "logout-all"}
        title="모든 기기에서 로그아웃할까요?"
        description="지금 쓰는 기기를 포함해 모든 기기에서 로그아웃돼요. 다시 쓰려면 기기마다 로그인해야 해요."
        confirmLabel="로그아웃"
        onCancel={() => setAsking(null)}
        onConfirm={() => void perform("logout-all")}
      />
      <ConfirmDialog
        open={asking === "withdraw"}
        title="탈퇴할까요?"
        description="탈퇴하면 이 계정으로 다시 로그인할 수 없고, 되돌릴 수 없어요."
        confirmLabel="회원 탈퇴"
        onCancel={() => setAsking(null)}
        onConfirm={() => void perform("withdraw")}
      />
    </div>
  );
}
