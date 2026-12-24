import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuthNavigation } from "./AuthNavigation";
import { logout, sessionSnapshot } from "./session";
vi.mock("./session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  connectSession: () => () => {},
  restoreSession: vi.fn(),
  logout: vi.fn(),
}));

function narrow(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}
function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AuthNavigation />
        <Link to="/somewhere">다른 곳</Link>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-member", role: "USER" },
  });
});
afterEach(() => vi.unstubAllGlobals());

it("넓은 화면에서는 회원 메뉴를 펼쳐 두고 메뉴 단추를 두지 않는다", () => {
  narrow(false);
  show();
  expect(
    screen.queryByRole("button", { name: "메뉴" }),
  ).not.toBeInTheDocument();
  expect(
    screen
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  ).toEqual([
    ["랭킹", "/rankings"],
    ["마이페이지", "/mypage"],
    ["다른 곳", "/somewhere"],
  ]);
  expect(screen.getByRole("button", { name: "로그아웃" })).toBeVisible();
});
it("좁은 화면에서는 메뉴 단추 하나로 접고 누르면 회원 메뉴가 열린다", async () => {
  narrow(true);
  show();
  const user = userEvent.setup();
  const toggle = screen.getByRole("button", { name: "메뉴" });
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(
    screen.queryByRole("link", { name: "마이페이지" }),
  ).not.toBeInTheDocument();
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  expect(
    within(panel)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toEqual(["랭킹", "마이페이지"]);
  expect(within(panel).getByRole("button", { name: "로그아웃" })).toBeVisible();
  expect(screen.queryByText("관리")).not.toBeInTheDocument();
});
it("Esc를 누르면 닫고 메뉴 단추로 초점을 돌려준다", async () => {
  narrow(true);
  show();
  const user = userEvent.setup();
  const toggle = screen.getByRole("button", { name: "메뉴" });
  await user.click(toggle);
  await user.tab();
  expect(screen.getByRole("link", { name: "랭킹" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(toggle).toHaveFocus();
  expect(screen.queryByRole("link", { name: "랭킹" })).not.toBeInTheDocument();
});
it("메뉴에서 다른 화면으로 가거나 바깥을 누르면 닫힌다", async () => {
  narrow(true);
  show();
  const user = userEvent.setup();
  const toggle = screen.getByRole("button", { name: "메뉴" });
  await user.click(toggle);
  await user.click(screen.getByRole("link", { name: "마이페이지" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await user.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  await user.click(screen.getByRole("link", { name: "다른 곳" }));
  expect(toggle).toHaveAttribute("aria-expanded", "false");
});
it("가입을 마치기 전에는 화면 폭과 상관없이 로그아웃만 보여 준다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-member", role: "USER", registered: false },
  });
  for (const compact of [false, true]) {
    narrow(compact);
    const { unmount } = show();
    expect(
      screen.queryByRole("button", { name: "메뉴" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "마이페이지" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "로그아웃" })).toBeVisible();
    unmount();
  }
});
it("관리자에게는 좁은 화면의 메뉴 안에 관리 항목 여덟 개를 접어서 보여 주고 가게라는 말을 쓴다", async () => {
  narrow(true);
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-admin", role: "ADMIN" },
  });
  show();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "메뉴" }));
  await user.click(screen.getByText("관리"));
  const group = screen.getByText("관리").closest("details")!;
  expect(
    within(group)
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  ).toEqual([
    ["관리 홈", "/admin"],
    ["제보 검수", "/admin/reports"],
    ["오류 신고", "/admin/information-reports"],
    ["가게 정보 정정", "/admin/restaurants"],
    ["원산지 정정", "/admin/origins"],
    ["지정 정보", "/admin/designations"],
    ["가게 매칭", "/admin/matches"],
    ["수집 관리", "/admin/ingestion"],
  ]);
  expect(screen.queryByText(/업소/)).not.toBeInTheDocument();
});
it("넓은 화면의 관리자 머리글에서는 관리가 관리 홈으로 가는 링크 하나다", () => {
  narrow(false);
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-admin", role: "ADMIN" },
  });
  show();
  expect(screen.getByRole("link", { name: "관리" })).toHaveAttribute(
    "href",
    "/admin",
  );
  expect(
    screen.queryByRole("link", { name: "제보 검수" }),
  ).not.toBeInTheDocument();
});
it("로그인하지 않았으면 좁은 화면에서도 메뉴 단추 없이 로그인만 보여 준다", () => {
  narrow(true);
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  show();
  expect(
    screen.queryByRole("button", { name: "메뉴" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "좋아요" }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toBeVisible();
});
it("메뉴에서 로그아웃한다", async () => {
  narrow(true);
  vi.mocked(logout).mockResolvedValue();
  show();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "메뉴" }));
  await user.click(screen.getByRole("button", { name: "로그아웃" }));
  expect(logout).toHaveBeenCalledTimes(1);
});
