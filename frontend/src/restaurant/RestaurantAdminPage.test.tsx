import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member, wideScreen } from "../test/admin";
import {
  correctRestaurant,
  findAdminRestaurants,
  getAdminRestaurant,
  type AdminRestaurant,
} from "./admin-api";
import {
  RestaurantAdminPage,
  RestaurantFinderPage,
} from "./RestaurantAdminPage";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
}));
vi.mock("./admin-api", async (original) => ({
  ...(await original<typeof import("./admin-api")>()),
  correctRestaurant: vi.fn(),
  getAdminRestaurant: vi.fn(),
  findAdminRestaurants: vi.fn(),
}));
const snapshot = {
  name: "가상 테스트 가게",
  address: "테스트 주소",
  businessStatus: "OPEN",
  latitude: 37.5,
  longitude: 127,
  phone: "02-123-4567",
  published: true,
};
const shop = (more: Partial<AdminRestaurant> = {}): AdminRestaurant => ({
  id: "shop",
  version: 4,
  snapshot,
  corrections: [],
  ...more,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(getAdminRestaurant).mockResolvedValue(shop());
});
afterEach(() => vi.unstubAllGlobals());
const show = () =>
  renderAdmin(
    <RestaurantAdminPage />,
    "/admin/restaurants/:id",
    "/admin/restaurants/shop",
  );
const find = (at = "/admin/restaurants") =>
  renderAdmin(<RestaurantFinderPage />, "/admin/restaurants", at);

it("일반 회원에게는 가게 관리 자료를 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(getAdminRestaurant).not.toHaveBeenCalled();
  find("/admin/restaurants?name=김치찌개");
  expect(findAdminRestaurants).not.toHaveBeenCalled();
});

it("가게 찾기는 두 글자 이상일 때만 찾고 폐업한 가게도 결과에 보여 준다", async () => {
  vi.mocked(findAdminRestaurants).mockResolvedValue({
    truncated: false,
    items: [
      {
        id: "open-shop",
        name: "가상 김치찌개",
        address: "테스트 주소 1",
        businessStatus: "OPEN",
      },
      {
        id: "closed-shop",
        name: "옛날 김치찌개",
        address: "테스트 주소 2",
        businessStatus: "CLOSED",
      },
    ],
  });
  find();
  const actor = userEvent.setup();
  expect(
    screen.getByText("가게 이름을 적고 찾기를 누르면 여기에 결과가 보여요."),
  ).toBeInTheDocument();
  await actor.type(screen.getByLabelText("가게 이름"), "김");
  await actor.click(screen.getByRole("button", { name: "찾기" }));
  expect(screen.getByLabelText("가게 이름")).toBeInvalid();
  expect(findAdminRestaurants).not.toHaveBeenCalled();
  await actor.type(screen.getByLabelText("가게 이름"), "치찌개");
  await actor.click(screen.getByRole("button", { name: "찾기" }));
  expect(await screen.findByText("찾은 가게 2곳")).toBeInTheDocument();
  expect(findAdminRestaurants).toHaveBeenCalledWith(
    "김치찌개",
    expect.any(AbortSignal),
  );
  const closed = screen.getByRole("link", { name: /옛날 김치찌개/ });
  expect(closed).toHaveAttribute("href", "/admin/restaurants/closed-shop");
  expect(
    within(closed.closest("li, tr")!).getByText("폐업"),
  ).toBeInTheDocument();
});

it("결과가 상한을 넘으면 이름을 더 자세히 적으라고 알리고, 없으면 없다고 알린다", async () => {
  vi.mocked(findAdminRestaurants).mockResolvedValueOnce({
    truncated: true,
    items: [{ id: "one", name: "가상 김치찌개", businessStatus: "OPEN" }],
  });
  const first = find("/admin/restaurants?name=김치");
  expect(
    await screen.findByText(
      "먼저 찾은 1곳만 보여요. 가게가 더 있으니 이름을 더 자세히 적어 주세요.",
    ),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("가게 이름")).toHaveValue("김치");
  first.unmount();
  vi.mocked(findAdminRestaurants).mockResolvedValueOnce({
    truncated: false,
    items: [],
  });
  const second = find("/admin/restaurants?name=없는가게");
  expect(
    await screen.findByText("이 이름으로 찾은 가게가 없어요."),
  ).toBeInTheDocument();
  second.unmount();
  vi.mocked(findAdminRestaurants).mockRejectedValueOnce(new ApiError(503));
  find("/admin/restaurants?name=김치");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "찾은 결과를 불러오지 못했어요.",
  );
});

it("필수 확인과 사유 없이 반영하지 않고, 바꾼 내용이 없으면 보내지 않는다", async () => {
  show();
  const actor = userEvent.setup();
  await actor.click(
    await screen.findByRole("button", { name: "가게 정보 정정 반영" }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "반영하지 못했어요. 빨갛게 표시한 곳을 확인해 주세요.",
  );
  expect(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  ).toBeInvalid();
  expect(
    screen.getByRole("checkbox", { name: /공개해도 되는 가게 전화번호/ }),
  ).toBeInvalid();
  expect(screen.getByLabelText("정정 사유와 확인한 근거")).toBeInvalid();
  await actor.click(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  );
  await actor.click(
    screen.getByRole("checkbox", { name: /공개해도 되는 가게 전화번호/ }),
  );
  await actor.type(
    screen.getByLabelText("정정 사유와 확인한 근거"),
    "다시 확인",
  );
  await actor.click(
    screen.getByRole("button", { name: "가게 정보 정정 반영" }),
  );
  expect(
    screen.getByText("바꾼 내용이 없어요. 고칠 곳을 바꾼 뒤 반영해 주세요."),
  ).toBeInTheDocument();
  expect(correctRestaurant).not.toHaveBeenCalled();
});

it("폐업 정정은 팝업에서 확인한 뒤 조회한 버전과 사유를 보내고, 충돌하면 적은 내용을 둔다", async () => {
  vi.mocked(correctRestaurant).mockRejectedValue(new ApiError(409));
  show();
  const actor = userEvent.setup();
  await actor.selectOptions(
    await screen.findByLabelText("영업 상태"),
    "CLOSED",
  );
  await actor.click(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  );
  await actor.click(
    screen.getByRole("checkbox", { name: /공개해도 되는 가게 전화번호/ }),
  );
  await actor.type(
    screen.getByLabelText("정정 사유와 확인한 근거"),
    "현장 폐업 확인",
  );
  await actor.click(
    screen.getByRole("button", { name: "가게 정보 정정 반영" }),
  );
  const dialog = screen.getByRole("dialog", {
    name: "이 가게를 폐업으로 바꿀까요?",
  });
  expect(correctRestaurant).not.toHaveBeenCalled();
  await actor.click(
    within(dialog).getByRole("button", { name: "폐업으로 바꾸기" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "그사이 다른 관리자가 이 가게 정보를 고쳤어요. 최신 내용을 다시 확인한 뒤 고쳐 주세요.",
  );
  expect(correctRestaurant).toHaveBeenCalledWith(
    "shop",
    expect.objectContaining({
      expectedVersion: 4,
      businessStatus: "CLOSED",
      reason: "현장 폐업 확인",
      phone: "02-123-4567",
      locationReviewed: true,
      businessPhoneReviewed: true,
    }),
  );
  expect(screen.getByLabelText("정정 사유와 확인한 근거")).toHaveValue(
    "현장 폐업 확인",
  );
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("좌표와 전화번호를 지우는 정정은 이전 값을 다시 보내지 않고 끝나면 알림 띠로 알린다", async () => {
  vi.mocked(correctRestaurant).mockResolvedValue(shop({ version: 5 }));
  show();
  const actor = userEvent.setup();
  await actor.clear(await screen.findByLabelText("위도"));
  await actor.clear(screen.getByLabelText("경도"));
  await actor.clear(screen.getByLabelText("공개할 가게 전화번호"));
  await actor.click(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  );
  await actor.type(
    screen.getByLabelText("정정 사유와 확인한 근거"),
    "잘못된 위치와 연락처 제거",
  );
  await actor.click(
    screen.getByRole("button", { name: "가게 정보 정정 반영" }),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "가게 정보 정정을 반영했어요.",
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  const input = vi.mocked(correctRestaurant).mock.calls[0]![1];
  expect(input).not.toHaveProperty("latitude");
  expect(input).not.toHaveProperty("longitude");
  expect(input.phone).toBe("");
});

it("정정 이력은 바꾸기 전과 뒤를 나란히 보여 주고, 없는 가게는 다시 찾을 길을 준다", async () => {
  vi.mocked(getAdminRestaurant).mockResolvedValueOnce(
    shop({
      corrections: [
        {
          id: "c1",
          createdAt: "2026-12-10T05:20:00Z",
          reason: "간판에서 주소 확인",
          before: { ...snapshot, address: "옛 테스트 주소" },
          after: snapshot,
        },
      ],
    }),
  );
  wideScreen();
  const first = show();
  expect(await screen.findByText("간판에서 주소 확인")).toBeInTheDocument();
  await userEvent.setup().click(screen.getByText("바꾸기 전과 뒤 보기"));
  const row = screen.getByRole("rowheader", { name: "주소" }).parentElement!;
  expect(row).toHaveTextContent("옛 테스트 주소");
  expect(row).toHaveTextContent("테스트 주소");
  first.unmount();
  vi.mocked(getAdminRestaurant).mockRejectedValueOnce(new ApiError(404));
  show();
  expect(
    await screen.findByText("이 가게를 찾을 수 없어요."),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "가게 다시 찾기" })).toHaveAttribute(
    "href",
    "/admin/restaurants",
  );
});
