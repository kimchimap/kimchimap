import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";

type Loaded = {
  key: string;
  status: "ready" | "failed" | "expired";
  url: string;
};

// 비공개 사진은 주소만으로 볼 수 없어 인증 요청으로 받아 화면에서만 쓰고 지운다.
export function usePrivatePhoto(id: string) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${id}:${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void authenticatedFetch(`/api/v1/media/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then((response) => response.blob())
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ key, status: "ready", url: objectUrl });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoaded({
          key,
          status:
            error instanceof ApiError && error.status === 410
              ? "expired"
              : "failed",
          url: "",
        });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, key]);
  const current = loaded?.key === key ? loaded : null;
  return {
    status: current?.status ?? ("loading" as const),
    url: current?.url ?? "",
    retry: () => setAttempt((value) => value + 1),
  };
}
