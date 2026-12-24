import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { MyPage } from "../mypage/MyPage";
import { logout, sessionSnapshot, withdrawAccount } from "./session";
vi.mock("./session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  logout: vi.fn(),
  withdrawAccount: vi.fn(),
}));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-member", role: "USER" },
  });
});
function show() {
  render(
    <MemoryRouter>
      <MyPage tab="account" />
    </MemoryRouter>,
  );
}
const confirm = (name: string) =>
  within(screen.getByRole("dialog")).getByRole("button", { name });

it("확인하지 않은 회원 탈퇴를 차단하고 팝업에서 한 번 더 확인한 뒤 완료를 표시한다", async () => {
  vi.mocked(withdrawAccount).mockResolvedValue();
  show();
  const user = userEvent.setup();
  expect(screen.getByRole("button", { name: "회원 탈퇴" })).toBeDisabled();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "회원 탈퇴" }));
  expect(screen.getByRole("dialog", { name: "탈퇴할까요?" })).toHaveTextContent(
    "되돌릴 수 없어요",
  );
  expect(withdrawAccount).not.toHaveBeenCalled();
  await user.click(confirm("회원 탈퇴"));
  expect(await screen.findByRole("status")).toHaveTextContent("탈퇴했어요");
  expect(
    screen.getByRole("link", { name: "처음으로 돌아가기" }),
  ).toHaveAttribute("href", "/");
  expect(withdrawAccount).toHaveBeenCalledTimes(1);
});
it("관리자 계정에는 탈퇴 대신 서버에서 정지하라고 알리고 로그아웃은 그대로 둔다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-admin", role: "ADMIN" },
  });
  show();
  expect(
    screen.getByText(/관리자 계정은 여기서 탈퇴할 수 없어요/),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "회원 탈퇴" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "모든 기기에서 로그아웃" }),
  ).toBeEnabled();
});
it("팝업에서 그만두면 탈퇴를 요청하지 않고 누른 단추로 초점을 돌려준다", async () => {
  show();
  const user = userEvent.setup();
  await user.click(screen.getByRole("checkbox"));
  await user.click(screen.getByRole("button", { name: "회원 탈퇴" }));
  await user.click(confirm("그만두기"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(withdrawAccount).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "회원 탈퇴" })).toHaveFocus();
});
it("전체 로그아웃 실패는 성공 안내를 표시하지 않고 재시도할 수 있다", async () => {
  vi.mocked(logout)
    .mockRejectedValueOnce(new ApiError(503))
    .mockResolvedValueOnce();
  show();
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: "모든 기기에서 로그아웃" }),
  );
  expect(logout).not.toHaveBeenCalled();
  await user.click(confirm("로그아웃"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "처리됐는지 확인하지 못했어요",
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "모든 기기에서 로그아웃" }),
  );
  await user.click(confirm("로그아웃"));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "모든 기기에서 로그아웃했어요",
  );
  expect(logout).toHaveBeenLastCalledWith(true);
});
it("로그인이 만료돼 실패하면 다시 로그인하라고 따로 알린다", async () => {
  vi.mocked(logout).mockRejectedValue(new ApiError(401));
  show();
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: "모든 기기에서 로그아웃" }),
  );
  await user.click(confirm("로그아웃"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "로그인이 만료됐어요. 다시 로그인해서 계정 상태를 확인해 주세요.",
  );
});
it("처리 중에는 다른 계정 종료 요청도 차단한다", async () => {
  vi.mocked(logout).mockImplementation(() => new Promise(() => {}));
  show();
  const user = userEvent.setup();
  await user.click(screen.getByRole("checkbox"));
  await user.click(
    screen.getByRole("button", { name: "모든 기기에서 로그아웃" }),
  );
  await user.click(confirm("로그아웃"));
  expect(screen.getByRole("button", { name: "회원 탈퇴" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "로그아웃 중…" })).toBeDisabled();
  expect(withdrawAccount).not.toHaveBeenCalled();
});
