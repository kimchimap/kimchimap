import { ApiError } from "../api/client";
import type { components } from "../api/generated";
import { adoptSession, postWithCsrf } from "./session";

export type PasswordAccepted = components["schemas"]["PasswordResponse"];

export async function submitPassword(
  loginId: string,
  password: string,
): Promise<PasswordAccepted> {
  const response = await postWithCsrf("/api/v1/auth/admin/password", {
    loginId,
    password,
  });
  const accepted = (await response.json()) as PasswordAccepted;
  if (!accepted.challenge) throw new ApiError(502);
  return accepted;
}

export function submitCode(challenge: string, code: string): Promise<void> {
  return adoptSession(async () => {
    await postWithCsrf("/api/v1/auth/admin/code", { challenge, code });
  });
}
