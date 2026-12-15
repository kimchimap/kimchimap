import { useEffect, useState } from "react";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";
import { Skeleton } from "../ui/Skeleton";

export function PrivatePhoto({ id, index }: { id: string; index: number }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    void authenticatedFetch(`/api/v1/media/${encodeURIComponent(id)}`, {
      signal: controller.signal,
    })
      .then((response) => response.blob())
      .then((blob) => {
        if (!controller.signal.aborted) {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 410) setExpired(true);
        else setFailed(true);
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  if (expired) return <p>사진 {index + 1}은 보관 기간이 지나 삭제되었어요.</p>;
  return failed ? (
    <p role="alert">
      사진 {index + 1}을 불러오지 못했어요. 페이지를 다시 열어 주세요.
    </p>
  ) : url ? (
    <img
      className="evidence-photo"
      src={url}
      alt={`제출한 원산지 표시판 ${index + 1}`}
    />
  ) : (
    <Skeleton shape="photo" label={`사진 ${index + 1}을 불러오고 있어요.`} />
  );
}
