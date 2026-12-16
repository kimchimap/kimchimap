import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { Where } from "../test/router";
import { AdminLoginPage } from "./AdminLoginPage";
import { submitCode, submitPassword } from "./adminLogin";
import { sessionSnapshot } from "./session";

vi.mock("./session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
}));
vi.mock("./adminLogin", () => ({
  submitPassword: vi.fn(),
  submitCode: vi.fn(),
}));
const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const link = {
  challenge: "test-challenge",
  otpSecret: secret,
  otpUri: `otpauth://totp/test:test-admin?secret=${secret}&issuer=test`,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
});
function show(state?: unknown) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/admin/login", state }]}>
      <Routes>
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}
async function passPassword(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("아이디"), "test-admin");
  await user.type(screen.getByLabelText("비밀번호"), "test-password");
  await user.click(screen.getByRole("button", { name: "계속" }));
}

it("빈 칸은 요청하지 않고 알려 주며 첫 빈 칸으로 초점을 옮긴다", async () => {
  const user = show();
  await user.click(screen.getByRole("button", { name: "계속" }));
  expect(screen.getByLabelText("아이디")).toHaveAccessibleDescription(
    "아이디를 입력해 주세요.",
  );
  expect(screen.getByLabelText("비밀번호")).toHaveAccessibleDescription(
    "비밀번호를 입력해 주세요.",
  );
  expect(screen.getByLabelText("아이디")).toHaveFocus();
  expect(submitPassword).not.toHaveBeenCalled();
});

it.each([
  [401, "ADMIN_LOGIN_INVALID", "아이디나 비밀번호가 맞지 않아요"],
  [400, undefined, "아이디나 비밀번호가 맞지 않아요"],
  [429, "ADMIN_LOGIN_LIMITED", "로그인 시도가 많아요"],
  [503, undefined, "로그인을 확인하지 못했어요"],
])(
  "비밀번호 확인이 %s(%s)로 거절되면 까닭을 알린다",
  async (status, code, text) => {
    vi.mocked(submitPassword).mockRejectedValue(new ApiError(status, code));
    const user = show();
    await passPassword(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "계속" })).toBeEnabled();
  },
);

it("첫 로그인에서는 QR과 설정 키로 OTP를 연결한다", async () => {
  vi.mocked(submitPassword).mockResolvedValue(link);
  vi.mocked(submitCode).mockResolvedValue();
  const user = show();
  await passPassword(user);
  expect(submitPassword).toHaveBeenCalledWith("test-admin", "test-password");
  expect(
    await screen.findByRole("heading", { name: "Google OTP 연결" }),
  ).toHaveFocus();
  expect(
    screen.getByRole("img", { name: "Google OTP 연결 QR 코드" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "이 휴대전화의 OTP 앱에서 열기" }),
  ).toHaveAttribute("href", link.otpUri);
  await user.click(screen.getByRole("button", { name: "키 복사" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "설정 키를 복사했어요.",
  );
  expect(await navigator.clipboard.readText()).toBe(secret);
  await user.type(screen.getByLabelText("인증번호"), "123 456");
  await user.click(screen.getByRole("button", { name: "연결하고 로그인" }));
  expect(submitCode).toHaveBeenCalledWith("test-challenge", "123456");
});

it("다음 로그인부터는 인증번호만 묻고 틀리면 그 칸에서 다시 받는다", async () => {
  vi.mocked(submitPassword).mockResolvedValue({ challenge: "test-challenge" });
  vi.mocked(submitCode).mockRejectedValue(
    new ApiError(401, "ADMIN_CODE_INVALID"),
  );
  const user = show();
  await passPassword(user);
  expect(
    await screen.findByRole("heading", { name: "인증번호 확인" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  const field = screen.getByLabelText("인증번호");
  await user.type(field, "12");
  await user.click(screen.getByRole("button", { name: "로그인" }));
  expect(field).toHaveAccessibleDescription(/6자리를 입력해 주세요/);
  expect(submitCode).not.toHaveBeenCalled();
  await user.type(field, "3456");
  await user.click(screen.getByRole("button", { name: "로그인" }));
  await waitFor(() =>
    expect(field).toHaveAccessibleDescription(/인증번호가 맞지 않아요/),
  );
  expect(field).toHaveFocus();
});

it.each([
  ["ADMIN_LOGIN_LIMITED", "로그인 시도가 많아요"],
  [undefined, "로그인을 확인하지 못했어요"],
])("인증번호 확인이 %s로 거절되면 같은 화면에서 알린다", async (code, text) => {
  vi.mocked(submitPassword).mockResolvedValue({ challenge: "test-challenge" });
  vi.mocked(submitCode).mockRejectedValue(new ApiError(429, code));
  const user = show();
  await passPassword(user);
  await user.type(await screen.findByLabelText("인증번호"), "123456");
  await user.click(screen.getByRole("button", { name: "로그인" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByRole("button", { name: "로그인" })).toBeEnabled();
});

it("시간이 지나면 처음으로 돌려보내고 입력한 비밀번호를 남기지 않는다", async () => {
  vi.mocked(submitPassword).mockResolvedValue(link);
  vi.mocked(submitCode).mockRejectedValue(
    new ApiError(401, "ADMIN_LOGIN_EXPIRED"),
  );
  const user = show();
  await passPassword(user);
  await user.type(await screen.findByLabelText("인증번호"), "123456");
  await user.click(screen.getByRole("button", { name: "연결하고 로그인" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "시간이 지나 처음부터 다시 로그인해야 해요.",
  );
  expect(screen.getByLabelText("비밀번호")).toHaveValue("");
});

it.each([
  ["/admin/reports", "/admin/reports"],
  ["https://untrusted.invalid/admin", "/admin"],
  [undefined, "/admin"],
])("로그인돼 있으면 %s 대신 안전한 관리자 주소로 보낸다", (from, to) => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-admin", role: "ADMIN" },
  });
  show(from);
  expect(screen.getByLabelText("현재 주소")).toHaveTextContent(to);
});
