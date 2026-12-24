import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { getLikeCount, getLikes, getLikeStatus, setLike } from "./api";
import { MyPage } from "../mypage/MyPage";
import { LikeToggle } from "./LikeToggle";
const member = {
  status: "authenticated",
  member: { id: "test-member", role: "USER" },
};
vi.mock("../auth/session", () => ({
  sessionSnapshot: () => member,
  subscribeSession: () => () => {},
}));
vi.mock("./api", () => ({
  getLikeCount: vi.fn(),
  getLikes: vi.fn(),
  getLikeStatus: vi.fn(),
  setLike: vi.fn(),
}));
beforeEach(() => {
  vi.mocked(getLikeCount).mockResolvedValue({ count: 3 });
  vi.mocked(getLikes).mockReset();
  vi.mocked(getLikeStatus).mockReset();
  vi.mocked(setLike).mockReset();
});
function show(element: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}
it("저장한 가게와 빈 상태를 구분해 표시하고 빈 상태에서는 지도로 보낸다", async () => {
  vi.mocked(getLikes).mockResolvedValue({ items: [] });
  show(<MyPage tab="likes" />);
  expect(
    await screen.findByText(/아직 좋아요한 가게가 없어요/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "지도에서 가게 찾기" }),
  ).toHaveAttribute("href", "/");
});
it("목록에서 좋아요를 해제하면 알림 띠로 알리고 되돌리기를 누르면 다시 좋아요한다", async () => {
  const item = {
    restaurantId: "test-restaurant",
    name: "가상 테스트 가게",
    address: "테스트 주소",
  };
  let saved = true;
  vi.mocked(getLikes).mockImplementation(() =>
    Promise.resolve({ items: saved ? [item] : [] }),
  );
  vi.mocked(getLikeStatus).mockImplementation(() => Promise.resolve({ saved }));
  vi.mocked(setLike).mockImplementation((_, next) => {
    saved = next;
    return Promise.resolve();
  });
  show(<MyPage tab="likes" />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "좋아요 해제" }));
  const toast = await screen.findByRole("status");
  expect(toast).toHaveTextContent("좋아요를 해제했어요.");
  expect(
    await screen.findByText(/아직 좋아요한 가게가 없어요/),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "되돌리기" }));
  expect(setLike).toHaveBeenLastCalledWith("test-restaurant", true);
  expect(
    await screen.findByRole("link", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(screen.queryByText("좋아요를 해제했어요.")).not.toBeInTheDocument();
});
it("되돌리지 못하면 성공한 것처럼 두지 않고 알린다", async () => {
  let saved = true;
  vi.mocked(getLikes).mockImplementation(() =>
    Promise.resolve({
      items: saved
        ? [{ restaurantId: "test-restaurant", name: "가상 테스트 가게" }]
        : [],
    }),
  );
  vi.mocked(getLikeStatus).mockImplementation(() => Promise.resolve({ saved }));
  vi.mocked(setLike).mockImplementation((_, next) => {
    if (next) return Promise.reject(new Error("test-network"));
    saved = false;
    return Promise.resolve();
  });
  show(<MyPage tab="likes" />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "좋아요 해제" }));
  await user.click(await screen.findByRole("button", { name: "되돌리기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "좋아요를 되돌리지 못했어요",
  );
  expect(
    screen.queryByRole("link", { name: "가상 테스트 가게" }),
  ).not.toBeInTheDocument();
});
it("좋아요 변경 후 서버 상태를 다시 확인한다", async () => {
  vi.mocked(getLikeStatus)
    .mockResolvedValueOnce({ saved: false })
    .mockResolvedValue({ saved: true });
  vi.mocked(setLike).mockResolvedValue();
  show(<LikeToggle restaurantId="test-restaurant" />);
  const user = userEvent.setup();
  await screen.findByRole("button", { name: "좋아요 추가" });
  await vi.waitFor(() =>
    expect(screen.getByRole("button", { name: "좋아요 추가" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "좋아요 추가" }));
  expect(
    await screen.findByRole("button", { name: "좋아요 해제" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(await screen.findByText("좋아요 3개")).toBeInTheDocument();
  expect(setLike).toHaveBeenCalledWith("test-restaurant", true);
});
it("좋아요 수를 처음 읽는 도중에 눌러도 누른 뒤의 수를 보여 준다", async () => {
  let answerFirst: (value: { count: number }) => void = () => {};
  vi.mocked(getLikeCount)
    .mockReset()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
    )
    .mockResolvedValue({ count: 1 });
  vi.mocked(getLikeStatus)
    .mockResolvedValueOnce({ saved: false })
    .mockResolvedValue({ saved: true });
  vi.mocked(setLike).mockResolvedValue();
  show(<LikeToggle restaurantId="test-restaurant" />);
  const user = userEvent.setup();
  await vi.waitFor(() =>
    expect(screen.getByRole("button", { name: "좋아요 추가" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "좋아요 추가" }));
  await screen.findByRole("button", { name: "좋아요 해제" });
  // 누르기 전에 보낸 요청이 뒤늦게 0으로 답해도 화면에 남지 않는다.
  answerFirst({ count: 0 });
  expect(await screen.findByText("좋아요 1개")).toBeInTheDocument();
  expect(screen.queryByText("좋아요 0개")).not.toBeInTheDocument();
});
it("좋아요 수를 단추 안에 천 단위로 끊어 보여 준다", async () => {
  vi.mocked(getLikeCount).mockResolvedValue({ count: 1204 });
  vi.mocked(getLikeStatus).mockResolvedValue({ saved: false });
  show(<LikeToggle restaurantId="test-restaurant" />);
  expect(await screen.findByText("좋아요 1204개")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "좋아요 추가" })).toHaveTextContent(
    "1,204",
  );
});
it("좋아요 수를 불러오지 못하면 숫자를 지어내지 않고 알린다", async () => {
  vi.mocked(getLikeCount).mockRejectedValue(new Error("test-network"));
  vi.mocked(getLikeStatus).mockResolvedValue({ saved: false });
  show(<LikeToggle restaurantId="test-restaurant" />);
  expect(
    await screen.findByText("좋아요 수를 불러오지 못했어요."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "좋아요 추가" })).toHaveTextContent(
    "",
  );
});
it("목록 장애를 빈 결과로 표시하지 않는다", async () => {
  vi.mocked(getLikes).mockRejectedValue(new Error("test-network"));
  show(<MyPage tab="likes" />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "불러오지 못했어요",
  );
  expect(
    screen.queryByText(/아직 좋아요한 가게가 없어요/),
  ).not.toBeInTheDocument();
  vi.mocked(getLikes).mockResolvedValue({ items: [] });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByText(/아직 좋아요한 가게가 없어요/),
  ).toBeInTheDocument();
});
