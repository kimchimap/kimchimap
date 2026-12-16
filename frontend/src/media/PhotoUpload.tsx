import { useEffect, useId, useRef, useState } from "react";
import type { components } from "../api/generated";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";
import { usePrivatePhoto } from "../report/usePrivatePhoto";
import { Notice } from "../ui/Notice";

type MediaItem = components["schemas"]["MediaItem"];

const tooLarge = "사진이 10MB보다 커요. 10MB 이하인 사진을 골라 주세요.";
const wrongType = "JPEG나 PNG 사진만 올릴 수 있어요. 다른 사진을 골라 주세요.";
const notUploaded =
  "사진을 올리지 못했어요. 파일 형식과 크기, 해상도를 확인하고 다시 시도해 주세요.";

function uploadError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.status === 401)
      return "로그인이 만료됐어요. 다시 로그인하고 올려 주세요.";
    if (cause.status === 429)
      return "사진 올리기 요청이 몰리고 있어요. 잠시 후 다시 시도해 주세요.";
    if (cause.status === 413) return tooLarge;
    if (cause.status === 415) return wrongType;
  }
  return notUploaded;
}

export function PhotoUpload({
  ids,
  onChange,
  max,
  title,
  help,
  inputId,
  error,
  disabled = false,
  onBusyChange,
}: {
  ids: string[];
  onChange: (ids: string[]) => void;
  max: number;
  title: string;
  help: string;
  inputId?: string;
  error?: string | undefined;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const generated = useId();
  const id = inputId ?? generated;
  const input = useRef<HTMLInputElement>(null);
  const tiles = useRef<HTMLUListElement>(null);
  const focusAfterChange = useRef<"picker" | "last" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; tile: boolean }>();
  const [announcement, setAnnouncement] = useState("");
  const full = ids.length >= max;

  useEffect(() => {
    // 사진을 빼거나 마지막 칸을 채워 초점이 있던 곳이 사라지면 가까운 곳으로 옮긴다.
    const target = focusAfterChange.current;
    focusAfterChange.current = null;
    if (target === "picker") input.current?.focus();
    if (target === "last")
      tiles.current
        ?.querySelector<HTMLButtonElement>("li:last-of-type button")
        ?.focus();
  }, [ids.length]);

  async function upload(file: File) {
    if (busy) return;
    setAnnouncement("");
    if (!new Set(["image/jpeg", "image/png"]).has(file.type))
      return setFailure({ text: wrongType, tile: false });
    if (file.size > 10 * 1024 * 1024)
      return setFailure({ text: tooLarge, tile: false });
    if (file.size === 0) return setFailure({ text: notUploaded, tile: false });
    setFailure(undefined);
    setBusy(true);
    onBusyChange?.(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await authenticatedFetch("/api/v1/media", {
        method: "POST",
        body: form,
      });
      const media = (await response.json()) as MediaItem;
      if (!media.id) throw new Error("사진 응답 식별자 누락");
      if (!ids.includes(media.id)) {
        if (ids.length + 1 >= max) focusAfterChange.current = "last";
        onChange([...ids, media.id].slice(0, max));
        setAnnouncement(`${ids.length + 1}번째 사진을 올렸어요.`);
      }
    } catch (cause) {
      setFailure({ text: uploadError(cause), tile: true });
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <section className="photo-upload" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="field-help" id={`${id}-help`}>
        {help}
      </p>
      <p className="photo-limit" id={`${id}-limit`}>
        {full
          ? `사진 ${max}장을 모두 올렸어요. 다른 사진을 올리려면 올린 사진을 먼저 빼 주세요.`
          : `사진은 ${max}장까지 올릴 수 있어요.`}
      </p>
      <ul className="photo-tiles" ref={tiles}>
        {ids.map((mediaId, index) => (
          <li key={mediaId}>
            <PhotoTile id={mediaId} order={index + 1} />
            <button
              type="button"
              className="photo-remove"
              disabled={disabled || busy}
              aria-label={`${index + 1}번째 사진 빼기`}
              onClick={() => {
                focusAfterChange.current = "picker";
                setAnnouncement(`${index + 1}번째 사진을 뺐어요.`);
                onChange(ids.filter((current) => current !== mediaId));
              }}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 6.4l3.2-3.2 1.6 1.6L9.6 8l3.2 3.2-1.6 1.6L8 9.6l-3.2 3.2-1.6-1.6L6.4 8 3.2 4.8l1.6-1.6z" />
              </svg>
            </button>
          </li>
        ))}
        {busy && (
          <li className="photo-tile is-uploading">
            <svg
              className="photo-spinner"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d="M12 3a9 9 0 1 0 9 9" />
            </svg>
            <span role="status">올리는 중</span>
          </li>
        )}
        {failure?.tile && !busy && (
          <li className="photo-tile is-failed">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v6.5M12 16.5v.5" />
            </svg>
            <span>올리지 못했어요</span>
          </li>
        )}
        {!full && (
          <li className="photo-tile is-picker">
            <input
              ref={input}
              id={id}
              className="sr-only"
              type="file"
              accept="image/jpeg,image/png"
              disabled={busy || disabled}
              aria-describedby={`${id}-help ${id}-limit${error ? ` ${id}-error` : ""}`}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void upload(file);
              }}
            />
            <label htmlFor={id}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              사진 고르기
            </label>
          </li>
        )}
      </ul>
      {failure && (
        <Notice tone="error" role="alert">
          {failure.text}
        </Notice>
      )}
      {error && (
        <Notice tone="error" id={`${id}-error`}>
          {error}
        </Notice>
      )}
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </section>
  );
}

function PhotoTile({ id, order }: { id: string; order: number }) {
  const photo = usePrivatePhoto(id);
  return (
    <div className="photo-tile is-uploaded">
      {photo.status === "ready" ? (
        <img src={photo.url} alt={`${order}번째 사진`} />
      ) : (
        <>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
            <circle cx="9" cy="10.5" r="1.5" />
            <path d="m6 17 4-3.5 3 2.5 2-1.5 3 2.5" />
          </svg>
          <span>{order}번째 사진</span>
        </>
      )}
    </div>
  );
}
