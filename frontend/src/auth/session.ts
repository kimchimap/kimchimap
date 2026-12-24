import type { components } from "../api/generated";
import { ApiError } from "../api/error";

type Member = components["schemas"]["MemberResponse"];
type SessionState =
  | {
      status: "unknown" | "loading" | "anonymous" | "expired" | "unavailable";
      member: null;
    }
  | { status: "authenticated"; member: Member };

let accessToken: string | null = null;
let state: SessionState = { status: "unknown", member: null };
let refreshFlight: Promise<void> | null = null;
let restoreFlight: Promise<void> | null = null;
let generation = 0;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();
const clearListeners = new Set<() => void>();

export const sessionSnapshot = () => state;
export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(next: SessionState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function clear(
  status: "anonymous" | "expired" | "unavailable",
  broadcast = false,
) {
  generation += 1;
  accessToken = null;
  clearListeners.forEach((listener) => listener());
  publish({ status, member: null });
  if (broadcast) channel?.postMessage({ type: "session-cleared" });
}

export function connectSession(clearPrivateCache: () => void) {
  clearListeners.add(clearPrivateCache);
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("kimchimap-session");
    channel.onmessage = (event) => {
      if (event.data?.type === "session-cleared") clear("anonymous");
    };
  }
  return () => {
    clearListeners.delete(clearPrivateCache);
    if (clearListeners.size === 0) {
      channel?.close();
      channel = null;
    }
  };
}

async function exclusive<T>(action: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("kimchimap-auth-cookie", action);
  }
  return action();
}

async function csrfHeaders(): Promise<Headers> {
  const response = await fetch("/api/v1/auth/csrf", {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new ApiError(response.status);
  const csrf = (await response.json()) as components["schemas"]["CsrfResponse"];
  if (!csrf.token || csrf.headerName !== "X-CSRF-TOKEN")
    throw new ApiError(502);
  return new Headers({ "X-CSRF-TOKEN": csrf.token });
}

/** 쿠키로 인증하는 요청을 보낸다. 거절되면 서버가 준 오류 코드를 함께 던진다. */
export async function postWithCsrf(
  path: string,
  body: unknown,
): Promise<Response> {
  const headers = await csrfHeaders();
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new ApiError(response.status, await problemCode(response));
  return response;
}

export function refreshSession(): Promise<void> {
  if (refreshFlight) return refreshFlight;
  const epoch = generation;
  refreshFlight = exclusive(async () => {
    if (epoch !== generation) throw new ApiError(401);
    const headers = await csrfHeaders();
    const response = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new ApiError(response.status);
    const body =
      (await response.json()) as components["schemas"]["AccessTokenResponse"];
    if (!body.accessToken || body.tokenType !== "Bearer")
      throw new ApiError(502);
    // 로그아웃 전에 시작한 응답으로 인증 상태를 되살리지 않는다.
    if (epoch !== generation) throw new ApiError(401);
    accessToken = body.accessToken;
  })
    .catch((error: unknown) => {
      if (epoch === generation)
        clear(
          error instanceof ApiError && error.status === 401
            ? "expired"
            : "unavailable",
          true,
        );
      throw error;
    })
    .finally(() => {
      refreshFlight = null;
    });
  return refreshFlight;
}

// 같은 409라도 까닭이 다르므로 서버가 준 오류 코드를 함께 전한다.
async function problemCode(response: Response): Promise<string | undefined> {
  const problem = (await response.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  return typeof problem?.code === "string" ? problem.code : undefined;
}

export async function authenticatedFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  if (!path.startsWith("/api/v1/") || path.includes("\\"))
    throw new Error("허용되지 않은 요청 주소예요.");
  if (
    !accessToken &&
    ["anonymous", "expired", "unavailable"].includes(state.status)
  )
    throw new ApiError(401);
  if (!accessToken) await refreshSession();
  const send = () => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(path, {
      ...options,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(15_000)])
        : AbortSignal.timeout(15_000),
    });
  };
  let response = await send();
  const method = (options.method ?? "GET").toUpperCase();
  // 쓰기 요청은 처리 여부를 알 수 없으므로 자동 재전송하지 않는다.
  if (response.status === 401 && (method === "GET" || method === "HEAD")) {
    await refreshSession();
    response = await send();
  }
  if (response.status === 401) clear("expired", true);
  if (!response.ok)
    throw new ApiError(response.status, await problemCode(response));
  return response;
}

export function restoreSession(): Promise<void> {
  if (restoreFlight) return restoreFlight;
  if (state.status !== "unknown") return Promise.resolve();
  publish({ status: "loading", member: null });
  const epoch = generation;
  restoreFlight = (async () => {
    try {
      const response = await authenticatedFetch("/api/v1/members/me");
      const member = (await response.json()) as Member;
      if (!member.id || (member.role !== "USER" && member.role !== "ADMIN"))
        throw new ApiError(502);
      if (epoch === generation) publish({ status: "authenticated", member });
    } catch (error) {
      if (state.status === "expired")
        publish({ status: "anonymous", member: null });
      else if (epoch === generation)
        clear(
          error instanceof ApiError && error.status === 401
            ? "anonymous"
            : "unavailable",
        );
    }
  })().finally(() => {
    restoreFlight = null;
  });
  return restoreFlight;
}

/** 프로필을 저장한 뒤 닉네임과 사진, 가입을 마쳤는지를 다시 읽어 화면에 알린다. */
export async function reloadMember(): Promise<void> {
  const epoch = generation;
  const response = await authenticatedFetch("/api/v1/members/me");
  const member = (await response.json()) as Member;
  if (epoch === generation && state.status === "authenticated")
    publish({ status: "authenticated", member });
}

/** 새 세션 쿠키를 받는 로그인을 하고, 이 탭과 다른 탭에 남은 앞선 로그인을 비운 뒤 새로 읽는다. */
export async function adoptSession(signIn: () => Promise<void>): Promise<void> {
  await restoreFlight;
  await exclusive(signIn);
  clear("anonymous", true);
  state = { status: "unknown", member: null };
  await restoreSession();
  if (sessionSnapshot().status !== "authenticated") throw new ApiError(503);
}

// 서버에 닿지 못해 확인하지 못한 로그인 상태를 이용자가 다시 확인할 때 쓴다.
export function retrySession(): Promise<void> {
  if (state.status === "unavailable")
    state = { status: "unknown", member: null };
  return restoreSession();
}

export async function logout(all = false): Promise<void> {
  if (all) return endAccountSession("logout-all");
  clear("anonymous", true);
  await exclusive(async () => {
    const headers = await csrfHeaders();
    const response = await fetch("/api/v1/auth/logout", {
      method: "POST",
      headers,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new ApiError(response.status);
  });
}

export function withdrawAccount(): Promise<void> {
  return endAccountSession("withdraw");
}

async function endAccountSession(
  action: "logout-all" | "withdraw",
): Promise<void> {
  const epoch = generation;
  await exclusive(async () => {
    if (!accessToken || epoch !== generation) throw new ApiError(401);
    const headers = await csrfHeaders();
    if (!accessToken || epoch !== generation) throw new ApiError(401);
    headers.set("Authorization", `Bearer ${accessToken}`);
    const response = await fetch(
      action === "withdraw" ? "/api/v1/members/me" : "/api/v1/auth/logout-all",
      {
        method: action === "withdraw" ? "DELETE" : "POST",
        headers,
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (response.status === 401) clear("expired", true);
    if (!response.ok) throw new ApiError(response.status);
    clear("anonymous", true);
  });
}
