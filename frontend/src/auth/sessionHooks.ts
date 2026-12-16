import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { connectSession, logout, restoreSession } from "./session";

// 머리글이 없는 화면에서도 로그인 상태가 이어지도록 앱 맨 위에서 한 번만 잇는다.
export function useSessionConnection() {
  const client = useQueryClient();
  useEffect(() => {
    const disconnect = connectSession(() => {
      void client.cancelQueries({ queryKey: ["private"] });
      client.removeQueries({ queryKey: ["private"] });
    });
    void restoreSession();
    return disconnect;
  }, [client]);
}

export function useSignOut() {
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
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
  return { signOut, signingOut, error };
}
