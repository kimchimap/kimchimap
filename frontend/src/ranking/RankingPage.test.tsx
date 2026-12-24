import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { sessionSnapshot } from "../auth/session";
import { getReportRanking } from "./api";
import { RankingPage } from "./RankingPage";

vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  retrySession: vi.fn(),
}));
vi.mock("./api", () => ({ getReportRanking: vi.fn() }));

function show(path = "/rankings") {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <RankingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: {
      id: "test-member",
      role: "USER",
      registered: true,
      nickname: "김치러버",
    },
  });
});

it("순위와 닉네임, 건수를 보여 주고 내 줄과 내 순위를 따로 알린다", async () => {
  vi.mocked(getReportRanking).mockResolvedValue({
    period: "ALL",
    entries: [
      { rank: 1, nickname: "배추도사", reports: 24, me: false },
      { rank: 2, nickname: "김치러버", reports: 1204, me: true },
      { rank: 2, nickname: "아삭아삭", reports: 1204, me: false },
    ],
    mine: { rank: 2, reports: 1204 },
  });
  show();
  const list = await screen.findByRole("list");
  expect(
    within(list)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual([
    "순위 1배추도사24건",
    "순위 2김치러버 (나)1,204건",
    "순위 2아삭아삭1,204건",
  ]);
  const mine = screen.getByRole("heading", { name: "내 순위" }).parentElement!;
  expect(mine).toHaveTextContent("순위 2김치러버1,204건");
  expect(getReportRanking).toHaveBeenCalledWith("ALL", expect.any(AbortSignal));
  expect(
    screen.getByText("지금까지 승인된 제보를 모두 세요."),
  ).toBeInTheDocument();
});

it("기간을 바꾸면 그 기간으로 다시 읽고 설명을 바꾼다", async () => {
  vi.mocked(getReportRanking).mockResolvedValue({ entries: [] });
  show();
  const user = userEvent.setup();
  const periods = screen.getByRole("group", { name: "랭킹 기간" });
  expect(
    within(periods)
      .getAllByRole("button")
      .map((button) => [
        button.textContent,
        button.getAttribute("aria-pressed"),
      ]),
  ).toEqual([
    ["전체", "true"],
    ["월간", "false"],
    ["주간", "false"],
    ["일간", "false"],
  ]);
  await user.click(within(periods).getByRole("button", { name: "주간" }));
  expect(
    screen.getByText("이번 주 월요일부터 승인된 제보를 세요."),
  ).toBeInTheDocument();
  expect(within(periods).getByRole("button", { name: "주간" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(getReportRanking).toHaveBeenLastCalledWith(
    "WEEKLY",
    expect.any(AbortSignal),
  );
  expect(
    await screen.findByText("이 기간에 승인된 제보가 아직 없어요."),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "지도에서 가게 찾기" }),
  ).toHaveAttribute("href", "/");
});

it("주소의 기간으로 열고, 모르는 기간은 전체로 본다", async () => {
  vi.mocked(getReportRanking).mockResolvedValue({ entries: [] });
  const { unmount } = show("/rankings?period=daily");
  expect(screen.getByText("오늘 승인된 제보를 세요.")).toBeInTheDocument();
  expect(getReportRanking).toHaveBeenLastCalledWith(
    "DAILY",
    expect.any(AbortSignal),
  );
  unmount();
  show("/rankings?period=yearly");
  expect(getReportRanking).toHaveBeenLastCalledWith(
    "ALL",
    expect.any(AbortSignal),
  );
});

it("승인된 제보가 없는 회원에게는 순위 대신 안내를, 순위를 매기지 않는 계정에는 내 순위를 보여 주지 않는다", async () => {
  const entries = [{ rank: 1, nickname: "배추도사", reports: 3, me: false }];
  vi.mocked(getReportRanking).mockResolvedValue({
    entries,
    mine: { reports: 0 },
  });
  const { unmount } = show();
  expect(
    await screen.findByText(
      "아직 승인된 제보가 없어요. 제보가 승인되면 순위가 보여요.",
    ),
  ).toBeInTheDocument();
  unmount();
  vi.mocked(getReportRanking).mockResolvedValue({ entries });
  show();
  expect(await screen.findByText("배추도사")).toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "내 순위" }),
  ).not.toBeInTheDocument();
});

it("불러오지 못하면 다시 시도할 수 있고, 로그인하지 않으면 읽지 않는다", async () => {
  vi.mocked(getReportRanking).mockRejectedValueOnce(new Error("network"));
  vi.mocked(getReportRanking).mockResolvedValue({ entries: [] });
  const { unmount } = show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "랭킹을 불러오지 못했어요.",
  );
  await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByText("이 기간에 승인된 제보가 아직 없어요."),
  ).toBeInTheDocument();
  unmount();
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  show();
  expect(
    screen.getByText("로그인한 뒤 랭킹을 볼 수 있어요"),
  ).toBeInTheDocument();
  expect(getReportRanking).not.toHaveBeenCalled();
});
