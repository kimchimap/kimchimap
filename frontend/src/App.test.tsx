import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { sessionSnapshot } from "./auth/session";

// 로그인 상태만 정하고, 로그인한 요청은 실제처럼 fetch로 나가게 둔다.
vi.mock("./auth/session", async (original) => {
  const { ApiError } = await import("./api/error");
  return {
    ...(await original<typeof import("./auth/session")>()),
    sessionSnapshot: vi.fn(),
    subscribeSession: () => () => {},
    connectSession: () => () => {},
    restoreSession: vi.fn(),
    authenticatedFetch: vi.fn(async (path: string, options?: RequestInit) => {
      const response = await fetch(path, options);
      if (!response.ok) throw new ApiError(response.status);
      return response;
    }),
  };
});

const member = {
  status: "authenticated" as const,
  member: { id: "test-member", role: "USER" as const },
};
const anonymous = { status: "anonymous" as const, member: null };

function renderApp(path = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.setItem("km-tutorial-seen", "1");
  vi.mocked(sessionSnapshot).mockReturnValue(member);
});
afterEach(() => vi.unstubAllGlobals());

describe("로그인한 회원의 화면", () => {
  it("업소 연락처 경로에서 실제 API 형식의 번호와 전화 링크를 표시한다", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            id: "test-restaurant",
            name: "가상 테스트 업소",
            address: "테스트 주소",
            contact: {
              display: "02-0000-0000",
              number: "0200000000",
              sourceName: "테스트 출처",
            },
          }),
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderApp("/restaurants/test-restaurant");
    expect(
      await screen.findByRole("heading", { name: "가상 테스트 업소" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "전화 걸기" })).toHaveAttribute(
      "href",
      "tel:0200000000",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/restaurants/test-restaurant",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("공개되지 않은 업소의 연락처에 전화 링크를 표시하지 않는다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(new Response("", { status: 404 })),
        ),
    );
    renderApp("/restaurants/test-restaurant");
    expect(
      await screen.findByText("공개된 가게 정보를 찾을 수 없어요."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "전화 걸기" }),
    ).not.toBeInTheDocument();
  });

  it("첫 화면에 지도를 열고 미확인 정보 안내와 실제 API 연결 상태를 표시한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation((url: string) =>
          Promise.resolve(
            new Response(
              JSON.stringify(
                url.endsWith("/search")
                  ? { items: [], truncated: false }
                  : url.includes("/catalogs/")
                    ? []
                    : { serviceName: "국산김치맵", status: "UP" },
              ),
            ),
          ),
        ),
    );
    renderApp();
    expect(
      screen.getByRole("heading", { name: "우리 동네 김치 지도" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/정보가 없다고 해서 수입산이라는 뜻은 아니에요/),
    ).toBeInTheDocument();
    expect(await screen.findByText("서버에 연결됐어요.")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "카카오로 시작하기" }),
    ).not.toBeInTheDocument();
  });

  it("연결 실패를 성공으로 표시하지 않고 다시 시도할 수 있다", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    renderApp();
    expect(
      await screen.findByText("서버에 연결하지 못했어요."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "다시 시도" }),
    ).toBeInTheDocument();
  });
});

describe("로그인하지 않았을 때", () => {
  beforeEach(() => vi.mocked(sessionSnapshot).mockReturnValue(anonymous));

  it("첫 화면에 지도 대신 소개를 보여 주고 가게를 검색하지 않는다", () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("network"));
    vi.stubGlobal("fetch", fetchMock);
    renderApp();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /국산 김치를 쓰는 식당을\s*지도에서 찾아요/,
      }),
    ).toBeInTheDocument();
    const starts = screen.getAllByRole("link", { name: "카카오로 시작하기" });
    expect(starts).toHaveLength(2);
    starts.forEach((start) =>
      expect(start).toHaveAttribute("href", "/api/v1/auth/login/kakao"),
    );
    expect(
      screen.getByRole("link", { name: "정보 확인 기준" }),
    ).toHaveAttribute("href", "/about/data");
    expect(
      screen.queryByRole("heading", { name: "우리 동네 김치 지도" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("소개의 가게와 날짜가 예시라는 것을 밝힌다", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    renderApp();
    expect(screen.getByText("예시로 만든 정보예요.")).toBeInTheDocument();
    expect(screen.getByText("예시 지도")).toBeInTheDocument();
  });

  it("가게 주소로 바로 와도 가게 정보를 읽지 않고 로그인을 안내한다", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("network"));
    vi.stubGlobal("fetch", fetchMock);
    renderApp("/restaurants/test-restaurant");
    expect(
      screen.getByRole("heading", {
        name: "로그인한 뒤 가게 정보를 볼 수 있어요",
      }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    // 머리글의 로그인이 아니라 안내 안의 로그인을 눌러야 돌아올 주소가 남는다.
    await userEvent.click(
      within(screen.getByRole("main")).getByRole("link", { name: "로그인" }),
    );
    expect(sessionStorage.getItem("km-login-return")).toContain(
      "/restaurants/test-restaurant",
    );
  });

  it("머리글 로고는 그림과 글자를 합친 이미지 하나다", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    renderApp();
    const home = screen.getByRole("link", { name: "국산김치맵" });
    expect(home).toHaveAttribute("href", "/");
    expect(home.querySelectorAll("img")).toHaveLength(1);
    expect(home).toHaveTextContent("");
  });
});

it("로그인을 확인하는 동안에는 소개도 지도도 보여 주지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "loading",
    member: null,
  });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
  renderApp();
  expect(screen.getByText("로그인을 확인하고 있어요.")).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "카카오로 시작하기" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "우리 동네 김치 지도" }),
  ).not.toBeInTheDocument();
});
