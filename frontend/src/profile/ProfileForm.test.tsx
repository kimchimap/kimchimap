import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/error";
import { reloadMember } from "../auth/session";
import { saveProfile, uploadAvatar } from "./api";
import { ProfileForm } from "./ProfileForm";

vi.mock("../auth/session", () => ({ reloadMember: vi.fn() }));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  saveProfile: vi.fn(),
  uploadAvatar: vi.fn(),
}));

const saved = vi.fn();
function show(mode: "signup" | "edit" = "signup", nickname?: string) {
  return render(
    <MemoryRouter>
      <ProfileForm mode={mode} nickname={nickname} onSaved={saved} />
    </MemoryRouter>,
  );
}
const photo = (type = "image/png", size = 4) =>
  new File([new Uint8Array(size)], "face.png", { type });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reloadMember).mockResolvedValue();
  URL.createObjectURL = vi.fn(() => "blob:test-avatar");
  URL.revokeObjectURL = vi.fn();
});

it("닉네임 형식이 맞지 않으면 서버에 보내지 않고 칸 아래에 알린다", async () => {
  show();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("닉네임"), "김");
  await user.click(screen.getByRole("button", { name: "가입 완료" }));
  expect(
    screen.getByText("2~12자로 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요."),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("닉네임")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(saveProfile).not.toHaveBeenCalled();
  expect(saved).not.toHaveBeenCalled();
});

it("사진 없이 닉네임만 정해도 가입을 마치고 회원 정보를 다시 읽는다", async () => {
  vi.mocked(saveProfile).mockResolvedValue();
  show();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("닉네임"), "  김치러버 ");
  await user.click(screen.getByRole("button", { name: "가입 완료" }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
  expect(saveProfile).toHaveBeenCalledWith({ nickname: "김치러버" });
  expect(reloadMember).toHaveBeenCalledTimes(1);
});

it("고른 사진을 올리고 그 번호를 닉네임과 함께 저장하며, 기본 그림으로 되돌릴 수 있다", async () => {
  vi.mocked(uploadAvatar).mockResolvedValue("test-avatar-id");
  vi.mocked(saveProfile).mockResolvedValue();
  const { container } = show();
  const user = userEvent.setup();
  expect(container.querySelector(".avatar img")).toBeNull();
  await user.upload(screen.getByLabelText("프로필 사진 파일"), photo());
  expect(
    await screen.findByRole("button", { name: "사진 바꾸기" }),
  ).toBeInTheDocument();
  expect(container.querySelector(".avatar img")).toHaveAttribute(
    "src",
    "blob:test-avatar",
  );
  await user.type(screen.getByLabelText("닉네임"), "kimchi_1");
  await user.click(screen.getByRole("button", { name: "가입 완료" }));
  await waitFor(() =>
    expect(saveProfile).toHaveBeenCalledWith({
      nickname: "kimchi_1",
      avatarMediaId: "test-avatar-id",
    }),
  );
  await user.click(screen.getByRole("button", { name: "기본 그림 쓰기" }));
  expect(container.querySelector(".avatar img")).toBeNull();
  expect(
    screen.getByRole("button", { name: "사진 고르기" }),
  ).toBeInTheDocument();
});

it("JPEG·PNG가 아니거나 10MB를 넘는 사진은 올리지 않고 이유를 알린다", async () => {
  show();
  const input = screen.getByLabelText<HTMLInputElement>("프로필 사진 파일");
  const user = userEvent.setup({ applyAccept: false });
  await user.upload(input, photo("image/gif"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "사진을 올리지 못했어요. JPEG나 PNG인지, 10MB보다 작은지 확인해 주세요.",
  );
  await user.upload(input, photo("image/png", 10 * 1024 * 1024 + 1));
  expect(screen.getByRole("alert")).toHaveTextContent("사진을 올리지 못했어요");
  expect(uploadAvatar).not.toHaveBeenCalled();
});

it.each([
  [
    "NICKNAME_TAKEN",
    409,
    "이미 쓰고 있는 닉네임이에요. 다른 닉네임을 적어 주세요.",
  ],
  [
    "NICKNAME_RESERVED",
    400,
    "쓸 수 없는 닉네임이에요. 다른 닉네임을 적어 주세요.",
  ],
])(
  "서버가 %s로 거절하면 닉네임 칸에 이유를 보여 주고 적은 내용을 지우지 않는다",
  async (code, status, message) => {
    vi.mocked(saveProfile).mockRejectedValue(new ApiError(status, code));
    show();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("닉네임"), "김치러버");
    await user.click(screen.getByRole("button", { name: "가입 완료" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByLabelText("닉네임")).toHaveValue("김치러버");
    expect(screen.getByLabelText("닉네임")).toHaveFocus();
    expect(saved).not.toHaveBeenCalled();
    expect(reloadMember).not.toHaveBeenCalled();
  },
);

it("가입을 마치지 못하면 알리고 다시 누를 수 있다", async () => {
  vi.mocked(saveProfile).mockRejectedValue(new ApiError(503));
  show();
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("닉네임"), "김치러버");
  await user.click(screen.getByRole("button", { name: "가입 완료" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "가입을 마치지 못했어요. 잠시 뒤 다시 시도해 주세요.",
  );
  expect(screen.getByRole("button", { name: "가입 완료" })).toBeEnabled();
});

it("프로필 수정에서는 지금 닉네임을 채워 두고 저장·취소를 보여 준다", async () => {
  vi.mocked(saveProfile).mockResolvedValue();
  show("edit", "김치러버");
  expect(screen.getByLabelText("닉네임")).toHaveValue("김치러버");
  expect(screen.getByRole("link", { name: "취소" })).toHaveAttribute(
    "href",
    "/mypage",
  );
  await userEvent.click(screen.getByRole("button", { name: "저장" }));
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
});
