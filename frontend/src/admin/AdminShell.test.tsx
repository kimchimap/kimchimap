import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import { ApiError } from "../api/client";
import { authenticatedFetch, logout, sessionSnapshot } from "../auth/session";
import { admin, user as member, wideScreen } from "../test/admin";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  connectSession: () => () => {},
  restoreSession: vi.fn(),
  retrySession: vi.fn(),
  authenticatedFetch: vi.fn(),
  logout: vi.fn(),
}));
const overview = {
  reports: { count: 12, oldestCreatedAt: "2026-12-09T01:00:00Z" },
  informationReports: { count: 3, oldestCreatedAt: "2026-12-11T01:00:00Z" },
  pendingMatches: 0,
  latestIngestionJob: {
    id: "job",
    sourceName: "가상 공공 자료",
    mode: "INCREMENTAL",
    status: "SUCCEEDED",
    requestedAt: "2026-12-14T18:00:00Z",
    readCount: 184,
    quarantinedCount: 2,
  },
};
function serve(body: unknown) {
  vi.mocked(authenticatedFetch).mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body))),
  );
}
function show(path = "/admin") {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  serve(overview);
});
afterEach(() => vi.unstubAllGlobals());

it("넓은 화면의 관리자 화면은 머리글과 바닥글 대신 옆 메뉴를 쓰고 대기 건수를 보여 준다", async () => {
  wideScreen();
  show();
  const menu = screen.getByRole("navigation", { name: "관리 메뉴" });
  expect(
    within(menu)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href")),
  ).toEqual([
    "/admin",
    "/admin/reports",
    "/admin/information-reports",
    "/admin/restaurants",
    "/admin/origins",
    "/admin/designations",
    "/admin/matches",
    "/admin/ingestion",
  ]);
  expect(within(menu).getByRole("link", { name: "관리 홈" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(
    await within(menu).findByRole("link", {
      name: /제보 검수\s*대기\s*12\s*건/,
    }),
  ).toBeInTheDocument();
  expect(
    within(menu).getByRole("link", { name: /오류 신고\s*대기\s*3\s*건/ }),
  ).toBeInTheDocument();
  expect(
    within(menu).getByRole("link", { name: "가게 매칭" }),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "지도로 돌아가기" })).toHaveAttribute(
    "href",
    "/",
  );
  expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("navigation", { name: "회원 메뉴" }),
  ).not.toBeInTheDocument();
  expect(authenticatedFetch).toHaveBeenCalledWith(
    "/api/v1/admin/overview",
    expect.anything(),
  );
});

it("옆 메뉴는 지금 있는 화면을 표시하고 로그아웃할 수 있다", async () => {
  wideScreen();
  vi.mocked(logout).mockResolvedValue();
  show("/admin/matches/some-match");
  const menu = screen.getByRole("navigation", { name: "관리 메뉴" });
  expect(within(menu).getByRole("link", { name: /가게 매칭/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(
    within(menu).getByRole("link", { name: "관리 홈" }),
  ).not.toHaveAttribute("aria-current");
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "로그아웃" }));
  expect(logout).toHaveBeenCalledOnce();
});

it("좁은 화면의 관리자 화면은 공개 머리글과 한 단을 쓰고 관리 홈으로 돌아갈 길을 준다", async () => {
  show("/admin/matches");
  expect(screen.getByRole("banner")).toBeInTheDocument();
  expect(
    screen.queryByRole("navigation", { name: "관리 메뉴" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "관리 홈으로 돌아가기" }),
  ).toHaveAttribute("href", "/admin");
});

it("관리자가 아니면 넓은 화면에서도 옆 메뉴를 만들지 않고 요약을 요청하지 않는다", () => {
  wideScreen();
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(
    screen.queryByRole("navigation", { name: "관리 메뉴" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("banner")).toBeInTheDocument();
  expect(authenticatedFetch).not.toHaveBeenCalled();
});

it("관리 홈은 기다리는 일의 건수와 가장 오래된 날, 최근 수집 작업을 보여 준다", async () => {
  show();
  const reports = await screen.findByRole("link", { name: /검토 대기 제보/ });
  expect(reports).toHaveAttribute("href", "/admin/reports");
  expect(reports).toHaveTextContent("12건");
  expect(reports).toHaveTextContent(
    "가장 오래 기다린 제보는 2026. 12. 9.에 들어왔어요",
  );
  expect(
    screen.getByRole("link", { name: /검토 대기 오류 신고/ }),
  ).toHaveTextContent("가장 오래 기다린 신고는 2026. 12. 11.에 들어왔어요");
  const matches = screen.getByRole("link", { name: /확인할 가게 매칭/ });
  expect(matches).toHaveTextContent("없음");
  expect(matches).toHaveTextContent("비교할 자료가 없어요");
  const job = screen.getByRole("region", { name: "최근 수집 작업" });
  expect(within(job).getByText("조회 범위 처리 완료")).toHaveClass(
    "status-badge",
  );
  expect(within(job).getByText("가상 공공 자료")).toBeInTheDocument();
  expect(within(job).getByText("184건")).toBeInTheDocument();
  expect(
    within(job).getByText(/모든 가게가 최신이라는 뜻은 아니에요/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "관리 홈으로 돌아가기" }),
  ).not.toBeInTheDocument();
});

it("처리할 일도 수집 작업도 없으면 그렇다고 알리고, 요약을 못 불러오면 다시 시도를 준다", async () => {
  serve({
    reports: { count: 0 },
    informationReports: { count: 0 },
    pendingMatches: 0,
  });
  const first = show();
  expect(
    await screen.findByText(
      "지금 처리할 일이 없어요. 새 제보나 신고가 들어오면 여기에 보여요.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("기다리는 제보가 없어요")).toBeInTheDocument();
  expect(screen.getByText("아직 수집 작업이 없어요.")).toBeInTheDocument();
  first.unmount();
  vi.mocked(authenticatedFetch).mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "할 일을 불러오지 못했어요.",
  );
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByRole("link", { name: /검토 대기 제보/ }),
  ).toBeInTheDocument();
});

it("창 폭이 바뀌어 틀이 달라져도 적던 내용이 남는다", async () => {
  let wide = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query.includes("min-width") ? wide : false;
    },
    addEventListener: (_type: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  show("/admin/restaurants");
  await userEvent.type(await screen.findByLabelText("가게 이름"), "가상 김치");
  act(() => {
    wide = false;
    listeners.forEach((listener) => listener());
  });
  expect(screen.getByRole("banner")).toBeInTheDocument();
  expect(screen.getByLabelText("가게 이름")).toHaveValue("가상 김치");
});
