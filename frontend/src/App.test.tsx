import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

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

afterEach(() => vi.unstubAllGlobals());

describe("공개 시작 화면", () => {
  it("업소 연락처 경로에서 실제 API 형식의 번호와 전화 링크를 표시한다", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith("/api/v1/auth/")
          ? new Response("", { status: 401 })
          : new Response(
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
      vi.fn().mockResolvedValue(new Response("", { status: 404 })),
    );
    renderApp("/restaurants/test-restaurant");
    expect(
      await screen.findByText("공개된 가게 정보를 찾을 수 없어요."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "전화 걸기" }),
    ).not.toBeInTheDocument();
  });
  it("미확인 정보 안내와 실제 API 연결 상태를 표시한다", async () => {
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
      screen.getByText(/정보가 없다고 해서 수입산이라는 뜻은 아니에요/),
    ).toBeInTheDocument();
    expect(await screen.findByText("서버에 연결됐어요.")).toBeInTheDocument();
  });

  it("머리글 로고는 그림과 글자를 합친 이미지 하나다", () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    renderApp();
    const home = screen.getByRole("link", { name: "국산김치맵" });
    expect(home).toHaveAttribute("href", "/");
    expect(home.querySelectorAll("img")).toHaveLength(1);
    expect(home).toHaveTextContent("");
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
