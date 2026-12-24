import type { components } from "../api/generated";
import { authenticatedFetch } from "../auth/session";

export const nicknamePattern = /^[가-힣A-Za-z0-9_]{2,12}$/;

export async function uploadAvatar(file: File): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  const response = await authenticatedFetch("/api/v1/media/avatars", {
    method: "POST",
    body,
  });
  const item = (await response.json()) as components["schemas"]["MediaItem"];
  if (!item.id) throw new Error("사진 번호를 받지 못했어요.");
  return item.id;
}

export async function saveProfile(
  profile: components["schemas"]["ProfileUpdate"],
): Promise<void> {
  await authenticatedFetch("/api/v1/members/me/profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
}
