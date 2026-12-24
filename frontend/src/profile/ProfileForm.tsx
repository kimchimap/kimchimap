import "./profile.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import { reloadMember } from "../auth/session";
import { TextField } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { Avatar } from "./Avatar";
import { nicknamePattern, saveProfile, uploadAvatar } from "./api";

const photoFailed =
  "사진을 올리지 못했어요. JPEG나 PNG인지, 10MB보다 작은지 확인해 주세요.";

/** 가입할 때와 마이페이지에서 고칠 때 함께 쓰는 닉네임·프로필 사진 양식 */
export function ProfileForm({
  mode,
  nickname: savedNickname = "",
  avatarMediaId: savedAvatar = null,
  onSaved,
}: {
  mode: "signup" | "edit";
  nickname?: string | undefined;
  avatarMediaId?: string | null | undefined;
  onSaved: () => void;
}) {
  const signup = mode === "signup";
  const picker = useRef<HTMLInputElement>(null);
  const [nickname, setNickname] = useState(savedNickname);
  const [avatar, setAvatar] = useState<string | null>(savedAvatar);
  const [preview, setPreview] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [nicknameError, setNicknameError] = useState("");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  // 닉네임을 고쳐야 하면 저장이 끝나 칸이 다시 열린 뒤 그 칸으로 초점을 옮긴다.
  useEffect(() => {
    if (nicknameError && !saving)
      document.getElementById("profile-nickname")?.focus();
  }, [nicknameError, saving]);

  async function choose(file: File) {
    setPhotoError("");
    if (
      !new Set(["image/jpeg", "image/png"]).has(file.type) ||
      file.size === 0 ||
      file.size > 10 * 1024 * 1024
    )
      return setPhotoError(photoFailed);
    setUploading(true);
    try {
      const id = await uploadAvatar(file);
      setAvatar(id);
      setPreview(URL.createObjectURL(file));
    } catch (cause) {
      setPhotoError(
        cause instanceof ApiError && cause.status === 429
          ? "사진을 너무 자주 올렸어요. 잠시 뒤 다시 시도해 주세요."
          : photoFailed,
      );
    } finally {
      setUploading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || uploading) return;
    const name = nickname.trim();
    setFailure("");
    if (!nicknamePattern.test(name)) {
      setNicknameError("2~12자로 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요.");
      return;
    }
    setNicknameError("");
    setSaving(true);
    try {
      await saveProfile({
        nickname: name,
        ...(avatar && { avatarMediaId: avatar }),
      });
      await reloadMember();
      onSaved();
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : undefined;
      if (code === "NICKNAME_TAKEN" || code === "NICKNAME_RESERVED") {
        setNicknameError(
          code === "NICKNAME_TAKEN"
            ? "이미 쓰고 있는 닉네임이에요. 다른 닉네임을 적어 주세요."
            : "쓸 수 없는 닉네임이에요. 다른 닉네임을 적어 주세요.",
        );
      } else if (code === "NICKNAME_INVALID")
        setNicknameError("2~12자로 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요.");
      else if (code === "MEDIA_NOT_FOUND")
        setPhotoError("고른 사진을 쓸 수 없어요. 사진을 다시 골라 주세요.");
      else
        setFailure(
          cause instanceof ApiError && cause.status === 401
            ? "로그인이 만료됐어요. 다시 로그인해 주세요."
            : signup
              ? "가입을 마치지 못했어요. 잠시 뒤 다시 시도해 주세요."
              : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.",
        );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="profile-form"
      noValidate
      onSubmit={(event) => void submit(event)}
    >
      <div className="profile-photo">
        <Avatar mediaId={avatar} source={preview} size={96} />
        <div>
          <div className="profile-photo-actions">
            <button
              type="button"
              disabled={uploading || saving}
              onClick={() => picker.current?.click()}
            >
              {uploading
                ? "올리는 중이에요"
                : avatar
                  ? "사진 바꾸기"
                  : "사진 고르기"}
            </button>
            {avatar && !uploading && (
              <button
                type="button"
                className="text-button"
                disabled={saving}
                onClick={() => {
                  setAvatar(null);
                  setPreview(undefined);
                  setPhotoError("");
                }}
              >
                기본 그림 쓰기
              </button>
            )}
          </div>
          <input
            ref={picker}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png"
            aria-label="프로필 사진 파일"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void choose(file);
            }}
          />
          {photoError ? (
            <p className="field-error" role="alert">
              {photoError}
            </p>
          ) : (
            <p className="field-help">
              JPEG나 PNG를 10MB까지 올릴 수 있어요. 고르지 않으면 기본 그림을
              써요.
            </p>
          )}
        </div>
      </div>
      <TextField
        id="profile-nickname"
        label="닉네임"
        value={nickname}
        maxLength={12}
        autoComplete="nickname"
        disabled={saving}
        error={nicknameError || undefined}
        help={
          nicknameError
            ? undefined
            : "2~12자로 한글, 영문, 숫자, 밑줄(_)을 쓸 수 있어요."
        }
        onChange={(event) => {
          setNickname(event.target.value);
          setNicknameError("");
        }}
      />
      {failure && (
        <Notice tone="error" role="alert">
          {failure}
        </Notice>
      )}
      <div className="profile-actions">
        <button
          type="submit"
          className="primary-button"
          disabled={saving || uploading}
        >
          {saving
            ? signup
              ? "가입을 마치는 중이에요"
              : "저장하는 중이에요"
            : signup
              ? "가입 완료"
              : "저장"}
        </button>
        {!signup && (
          <Link className="button" to="/mypage">
            취소
          </Link>
        )}
      </div>
      {signup && (
        <p className="field-help">
          닉네임과 사진은 마이페이지에서 언제든 바꿀 수 있어요.
        </p>
      )}
    </form>
  );
}
