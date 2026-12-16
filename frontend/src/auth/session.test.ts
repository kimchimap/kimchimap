import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
let session: typeof import("./session");
let disconnect: (() => void) | undefined;
beforeEach(async () => {
  vi.resetModules();
  session = await import("./session");
});
afterEach(() => {
  disconnect?.();
  disconnect = undefined;
  vi.unstubAllGlobals();
});

function server() {
  return vi.fn((url: string, options?: RequestInit) => {
    if (url.endsWith("/csrf"))
      return Promise.resolve(
        json({ token: "test-csrf", headerName: "X-CSRF-TOKEN" }),
      );
    if (url.endsWith("/refresh")) {
      expect(new Headers(options?.headers).get("X-CSRF-TOKEN")).toBe(
        "test-csrf",
      );
      return Promise.resolve(
        json({ accessToken: "test-service-access", tokenType: "Bearer" }),
      );
    }
    if (url.endsWith("/logout"))
      return Promise.resolve(new Response(null, { status: 204 }));
    expect(new Headers(options?.headers).get("Authorization")).toBe(
      "Bearer test-service-access",
    );
    return Promise.resolve(json({ id: "test-member", role: "USER" }));
  });
}

describe("브라우저 인증 세션", () => {
  it("동시 요청은 한 번만 갱신하고 토큰을 브라우저 저장소에 쓰지 않는다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    const local = vi.spyOn(Storage.prototype, "setItem");
    await Promise.all([
      session.refreshSession(),
      session.refreshSession(),
      session.refreshSession(),
    ]);
    expect(
      fetch.mock.calls.filter(([url]) => url.endsWith("/refresh")),
    ).toHaveLength(1);
    expect(local).not.toHaveBeenCalled();
    local.mockRestore();
  });

  it("거절된 요청은 상태와 서버 오류 코드를 함께 전하고, 본문이 없으면 상태만 전한다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    await session.refreshSession();
    fetch.mockImplementationOnce(() =>
      Promise.resolve(json({ code: "RESTAURANT_SOURCE_CONFLICT" }, 409)),
    );
    await expect(
      session.authenticatedFetch("/api/v1/admin/matches/review"),
    ).rejects.toMatchObject({
      status: 409,
      code: "RESTAURANT_SOURCE_CONFLICT",
    });
    fetch.mockImplementationOnce(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    );
    await expect(
      session.authenticatedFetch("/api/v1/admin/matches/review"),
    ).rejects.toMatchObject({ status: 503, code: undefined });
  });

  it("탭 잠금 안에서 쿠키 갱신을 수행한다", async () => {
    const fetch = server();
    const lock = vi.fn((_name: string, action: () => Promise<void>) =>
      action(),
    );
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("navigator", { locks: { request: lock } });
    await session.refreshSession();
    expect(lock).toHaveBeenCalledWith(
      "kimchimap-auth-cookie",
      expect.any(Function),
    );
  });

  it("복구 후 로그아웃하면 사용자 캐시와 메모리 상태를 정리한다", async () => {
    vi.stubGlobal("fetch", server());
    const clear = vi.fn();
    disconnect = session.connectSession(clear);
    await Promise.all([session.restoreSession(), session.restoreSession()]);
    expect(session.sessionSnapshot()).toEqual({
      status: "authenticated",
      member: { id: "test-member", role: "USER" },
    });
    await session.logout();
    expect(clear).toHaveBeenCalled();
    expect(session.sessionSnapshot().status).toBe("anonymous");
  });

  it("쓰기 요청의 인증 실패는 자동으로 재전송하지 않는다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    await session.refreshSession();
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 401 })),
    );
    await expect(
      session.authenticatedFetch("/api/v1/reports", { method: "POST" }),
    ).rejects.toMatchObject({ status: 401 });
    expect(
      fetch.mock.calls.filter(([url]) => url.endsWith("/reports")),
    ).toHaveLength(1);
    expect(session.sessionSnapshot().status).toBe("expired");
  });

  it("읽기 재전송도 한 번으로 제한하고 권한 부족에는 갱신하지 않는다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    await session.refreshSession();
    const original = fetch.getMockImplementation()!;
    fetch.mockImplementation((url, options) =>
      url.endsWith("/reports")
        ? Promise.resolve(new Response(null, { status: 401 }))
        : original(url, options),
    );
    await expect(
      session.authenticatedFetch("/api/v1/reports"),
    ).rejects.toMatchObject({ status: 401 });
    expect(
      fetch.mock.calls.filter(([url]) => url.endsWith("/reports")),
    ).toHaveLength(2);
    expect(
      fetch.mock.calls.filter(([url]) => url.endsWith("/refresh")),
    ).toHaveLength(2);
    fetch.mockImplementation(original);
    await session.refreshSession();
    fetch.mockClear();
    fetch.mockImplementation(() =>
      Promise.resolve(new Response(null, { status: 403 })),
    );
    await expect(
      session.authenticatedFetch("/api/v1/admin/reports"),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("로그아웃 전 시작한 갱신 응답이 인증을 복원하지 못한다", async () => {
    let release!: (response: Response) => void;
    const fetch = server();
    const original = fetch.getMockImplementation()!;
    fetch.mockImplementation((url, options) =>
      url.endsWith("/refresh")
        ? new Promise<Response>((resolve) => {
            release = resolve;
          })
        : original(url, options),
    );
    vi.stubGlobal("fetch", fetch);
    const refreshing = session.refreshSession();
    const rejected = expect(refreshing).rejects.toMatchObject({ status: 401 });
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    await session.logout();
    release(json({ accessToken: "test-late-access", tokenType: "Bearer" }));
    await rejected;
    expect(session.sessionSnapshot().status).toBe("anonymous");
  });

  it("갱신 장애는 무한 재시도하지 않고 공개 화면을 위한 상태로 남긴다", async () => {
    const fetch = vi.fn(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    );
    vi.stubGlobal("fetch", fetch);
    await session.restoreSession();
    expect(session.sessionSnapshot().status).toBe("unavailable");
    expect(fetch).toHaveBeenCalledTimes(1);
    await session.restoreSession();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("확인하지 못한 로그인 상태는 이용자가 다시 시도할 때만 다시 확인한다", async () => {
    const fetch = vi.fn((url: string, options?: RequestInit) => {
      void url;
      void options;
      return Promise.resolve(new Response(null, { status: 503 }));
    });
    vi.stubGlobal("fetch", fetch);
    await session.restoreSession();
    expect(session.sessionSnapshot().status).toBe("unavailable");
    fetch.mockImplementation(server());
    await session.retrySession();
    expect(session.sessionSnapshot().status).toBe("authenticated");
  });

  it("로그아웃한 상태에서는 다시 시도해도 쿠키로 로그인을 되살리지 않는다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    await session.restoreSession();
    await session.logout();
    fetch.mockClear();
    await session.retrySession();
    expect(session.sessionSnapshot().status).toBe("anonymous");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("계정 종료 요청", () => {
  it("전체 로그아웃은 CSRF와 서비스 토큰을 보내고 성공 후 캐시를 지운다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    const clear = vi.fn();
    disconnect = session.connectSession(clear);
    await session.restoreSession();
    await session.logout(true);
    const request = fetch.mock.calls.find(([url]) =>
      url.endsWith("/logout-all"),
    );
    expect(request).toBeDefined();
    expect(new Headers(request![1]?.headers).get("X-CSRF-TOKEN")).toBe(
      "test-csrf",
    );
    expect(new Headers(request![1]?.headers).get("Authorization")).toBe(
      "Bearer test-service-access",
    );
    expect(clear).toHaveBeenCalledTimes(1);
    expect(session.sessionSnapshot().status).toBe("anonymous");
  });
  it("탈퇴 실패는 자동 재전송하거나 성공으로 정리하지 않고 명시적 재시도를 허용한다", async () => {
    const fetch = server();
    vi.stubGlobal("fetch", fetch);
    const clear = vi.fn();
    disconnect = session.connectSession(clear);
    await session.restoreSession();
    const original = fetch.getMockImplementation()!;
    fetch.mockImplementation((url, options) =>
      options?.method === "DELETE"
        ? Promise.resolve(new Response(null, { status: 503 }))
        : original(url, options),
    );
    await expect(session.withdrawAccount()).rejects.toMatchObject({
      status: 503,
    });
    expect(
      fetch.mock.calls.filter(([, options]) => options?.method === "DELETE"),
    ).toHaveLength(1);
    expect(clear).not.toHaveBeenCalled();
    expect(session.sessionSnapshot().status).toBe("authenticated");
    fetch.mockImplementation((url, options) =>
      options?.method === "DELETE"
        ? Promise.resolve(new Response(null, { status: 204 }))
        : original(url, options),
    );
    await session.withdrawAccount();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(session.sessionSnapshot().status).toBe("anonymous");
  });
});

it("로그아웃 뒤 남은 보호 요청은 쿠키로 세션을 다시 갱신하지 않는다", async () => {
  const fetch = server();
  vi.stubGlobal("fetch", fetch);
  await session.restoreSession();
  await session.logout();
  fetch.mockClear();
  await expect(
    session.authenticatedFetch("/api/v1/reports"),
  ).rejects.toMatchObject({ status: 401 });
  expect(fetch).not.toHaveBeenCalled();
});

it("관리자로 로그인하면 앞선 회원 자료를 비우고 새 세션으로 바꾼다", async () => {
  const fetch = server();
  vi.stubGlobal("fetch", fetch);
  const clearCache = vi.fn();
  disconnect = session.connectSession(clearCache);
  await session.restoreSession();
  fetch.mockClear();
  await session.adoptSession(async () => {
    await session.refreshSession();
  });
  expect(clearCache).toHaveBeenCalledTimes(1);
  expect(session.sessionSnapshot().status).toBe("authenticated");
  expect(
    fetch.mock.calls.filter(([url]) => url.endsWith("/members/me")),
  ).toHaveLength(1);
});

it("로그인이 거절되면 지금 로그인 상태를 그대로 둔다", async () => {
  vi.stubGlobal("fetch", server());
  await session.restoreSession();
  await expect(
    session.adoptSession(() => Promise.reject(new Error("거절"))),
  ).rejects.toThrow("거절");
  expect(session.sessionSnapshot().status).toBe("authenticated");
});

it("쿠키 요청이 거절되면 서버 오류 코드를 전한다", async () => {
  const fetch = server();
  vi.stubGlobal("fetch", fetch);
  fetch.mockImplementationOnce(() =>
    Promise.resolve(json({ token: "test-csrf", headerName: "X-CSRF-TOKEN" })),
  );
  fetch.mockImplementationOnce((_url, options) => {
    const headers = new Headers(options?.headers);
    expect(headers.get("X-CSRF-TOKEN")).toBe("test-csrf");
    expect(options?.body).toBe('{"code":"123456"}');
    return Promise.resolve(json({ code: "ADMIN_CODE_INVALID" }, 401));
  });
  await expect(
    session.postWithCsrf("/api/v1/auth/admin/code", { code: "123456" }),
  ).rejects.toMatchObject({ status: 401, code: "ADMIN_CODE_INVALID" });
});
