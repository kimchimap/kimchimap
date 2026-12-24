import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { MemberGate } from "./MemberGate";
import { takeReturnPath } from "./returnPath";
import { retrySession, sessionSnapshot } from "./session";
vi.mock("./session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  retrySession: vi.fn(),
}));
beforeEach(() => vi.clearAllMocks());
function show() {
  render(
    <MemoryRouter>
      <MemberGate>
        <p>회원만 보는 내용</p>
      </MemberGate>
    </MemoryRouter>,
  );
}

it("로그인하지 않았으면 내용을 숨기고 로그인 단추를 준다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  show();
  expect(screen.getByText("로그인한 뒤 이용해 주세요")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
    "href",
    "/login",
  );
  expect(screen.queryByText("회원만 보는 내용")).not.toBeInTheDocument();
});
it("로그인을 누르면 보던 화면을 기억해 로그인 뒤 돌아올 수 있게 한다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  render(
    <MemoryRouter initialEntries={["/reports/new?placeId=12345&name=test"]}>
      <MemberGate>
        <p>회원만 보는 내용</p>
      </MemberGate>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getByRole("link", { name: "로그인" }));
  expect(takeReturnPath()).toBe("/reports/new?placeId=12345&name=test");
});
it("관리자 화면에서는 관리자 로그인으로 보내고 돌아올 주소를 함께 넘긴다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  function Destination() {
    const location = useLocation();
    return (
      <p>
        {location.pathname} {String(location.state)}
      </p>
    );
  }
  render(
    <MemoryRouter initialEntries={["/admin/reports"]}>
      <Routes>
        <Route
          path="/admin/reports"
          element={<MemberGate admin>관리자만 보는 내용</MemberGate>}
        />
        <Route path="/admin/login" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
  expect(screen.queryByText("관리자만 보는 내용")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("link", { name: "관리자 로그인" }));
  expect(screen.getByText("/admin/login /admin/reports")).toBeInTheDocument();
});
it("로그인 확인에 실패하면 로그인하라는 말 대신 다시 시도하게 한다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "unavailable",
    member: null,
  });
  show();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "로그인됐는지 확인하지 못했어요",
  );
  expect(
    screen.queryByText("로그인한 뒤 이용해 주세요"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "로그인" }),
  ).not.toBeInTheDocument();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(retrySession).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("회원만 보는 내용")).not.toBeInTheDocument();
});
it("로그인한 회원에게는 내용을 보여 준다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-member", role: "USER" },
  });
  show();
  expect(screen.getByText("회원만 보는 내용")).toBeInTheDocument();
});
