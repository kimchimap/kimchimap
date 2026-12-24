import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError, getRestaurant } from "../api/client";
import { authenticatedFetch, sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member, wideScreen } from "../test/admin";
import { AdminReportsPage } from "./AdminReportPages";
import {
  getCatalogs,
  getReport,
  getReports,
  sendReport,
  type Report,
} from "./api";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
  retrySession: vi.fn(),
}));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  getReports: vi.fn(),
  getReport: vi.fn(),
  getCatalogs: vi.fn(),
  sendReport: vi.fn(),
}));
vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  getRestaurant: vi.fn(),
}));
vi.mock("../map/LocationPreview", () => ({
  LocationPreview: () => <p>위치 미리보기</p>,
}));
const report = (more: Partial<Report> = {}): Report => ({
  id: "test-report",
  restaurantId: "test-shop",
  restaurantName: "가상 테스트 가게",
  restaurantAddress: "테스트 주소",
  state: "PENDING",
  version: 3,
  createdAt: "2026-12-09T01:00:00Z",
  submission: {
    restaurantId: "test-shop",
    scopeName: "배추김치",
    usage: "SIDE_DISH",
    observedOn: "2026-12-08",
    claims: [
      {
        ingredientId: "cabbage",
        classification: "DOMESTIC",
        components: [{ kind: "DOMESTIC", countryCode: "KR" }],
        originalExpression: "배추: 국내산",
      },
      {
        ingredientId: "pepper",
        classification: "MIXED",
        components: [
          { kind: "DOMESTIC", countryCode: "KR" },
          { kind: "IMPORTED_SPECIFIED", countryCode: "CN" },
        ],
        originalExpression: "고춧가루: 국내산, 중국산",
      },
    ],
    mediaIds: ["photo-1", "photo-2"],
    publicationConsent: true,
  },
  reviews: [],
  ...more,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(getCatalogs).mockResolvedValue({
    ingredients: [
      { id: "cabbage", name: "배추" },
      { id: "pepper", name: "고춧가루" },
    ],
    countries: [
      { code: "KR", name: "대한민국" },
      { code: "CN", name: "중국" },
    ],
  });
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    scopes: [
      { id: "scope-1", name: "배추김치", usage: "SIDE_DISH", origins: [] },
      { id: "scope-2", name: "김치찌개", usage: "STEW", origins: [] },
    ],
  } as Awaited<ReturnType<typeof getRestaurant>>);
  vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(404));
});
afterEach(() => vi.unstubAllGlobals());
// 사진 미리보기 실패도 알림이라서 양식 안의 알림만 본다.
const formAlert = () =>
  within(
    screen.getByRole("button", { name: "검수 결과 반영" }).closest("form")!,
  ).findByRole("alert");
const show = (at = "/admin/reports") =>
  renderAdmin(<AdminReportsPage />, "/admin/reports/:id?", at);

it("일반 회원에게는 제보 검수 목록을 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(getReports).not.toHaveBeenCalled();
});

it("검토 대기 목록에 전체 건수와 제보 종류를 보여 주고 상태를 바꾸면 그 상태로 다시 묻는다", async () => {
  vi.mocked(getReports).mockResolvedValue({
    totalCount: 12,
    nextCursor: "next",
    items: [
      {
        id: "new-place",
        restaurantName: "새로 찍은 가게",
        newLocation: true,
        state: "PENDING",
        createdAt: "2026-12-09T01:00:00Z",
      },
      {
        id: "known-place",
        restaurantName: "원래 있던 가게",
        newLocation: false,
        state: "PENDING",
        createdAt: "2026-12-10T01:00:00Z",
      },
    ],
  });
  show();
  const row = await screen.findByRole("link", { name: /새로 찍은 가게/ });
  expect(getReports).toHaveBeenCalledWith(
    true,
    "PENDING",
    undefined,
    expect.any(AbortSignal),
  );
  expect(row).toHaveAttribute("href", "/admin/reports/new-place");
  expect(within(row).getByText("새 가게 제보")).toBeInTheDocument();
  expect(within(row).getByText("검토 대기")).toHaveClass("status-badge");
  expect(within(row).getByText("제보한 날 2026. 12. 9.")).toBeInTheDocument();
  expect(
    within(screen.getByRole("link", { name: /원래 있던 가게/ })).getByText(
      "이미 있는 가게 제보",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("검토 대기 12건 가운데 2건")).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("검수 대기");
  expect(document.body).not.toHaveTextContent("업소");
  const actor = userEvent.setup();
  vi.mocked(getReports).mockResolvedValue({ items: [], totalCount: 0 });
  await actor.selectOptions(screen.getByLabelText("상태"), "APPROVED");
  expect(getReports).toHaveBeenLastCalledWith(
    true,
    "APPROVED",
    undefined,
    expect.any(AbortSignal),
  );
  expect(
    await screen.findByText("이 상태의 제보가 없어요."),
  ).toBeInTheDocument();
});

it("검토할 제보가 없으면 그렇다고 알리고, 목록을 못 불러오면 빈 목록 대신 다시 시도를 준다", async () => {
  vi.mocked(getReports).mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "제보 목록을 불러오지 못했어요.",
  );
  expect(screen.queryByText("검토할 제보가 없어요.")).not.toBeInTheDocument();
  vi.mocked(getReports).mockResolvedValue({ items: [], totalCount: 0 });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(await screen.findByText("검토할 제보가 없어요.")).toBeInTheDocument();
});

it("더 불러오다 실패하면 받은 목록은 두고 그 자리에서 다시 시도한다", async () => {
  vi.mocked(getReports).mockResolvedValueOnce({
    totalCount: 3,
    nextCursor: "next",
    items: [
      { id: "first", restaurantName: "첫 가게", state: "PENDING" },
      { id: "second", restaurantName: "둘째 가게", state: "PENDING" },
    ],
  });
  vi.mocked(getReports).mockRejectedValueOnce(new ApiError(503));
  show();
  const actor = userEvent.setup();
  await actor.click(await screen.findByRole("button", { name: "더 보기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "제보를 더 불러오지 못했어요.",
  );
  expect(screen.getByRole("link", { name: /첫 가게/ })).toBeInTheDocument();
  vi.mocked(getReports).mockResolvedValueOnce({
    totalCount: 3,
    items: [{ id: "third", restaurantName: "셋째 가게", state: "PENDING" }],
  });
  await actor.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByRole("link", { name: /셋째 가게/ }),
  ).toBeInTheDocument();
  expect(getReports).toHaveBeenLastCalledWith(
    true,
    "PENDING",
    "next",
    expect.any(AbortSignal),
  );
});

it("넓은 화면은 목록 옆에 고른 제보가 없다고 알리고, 좁은 화면은 상세에서 목록으로 돌아갈 길을 준다", async () => {
  vi.mocked(getReports).mockResolvedValue({ items: [], totalCount: 0 });
  vi.mocked(getReport).mockResolvedValue(report());
  wideScreen();
  const first = show();
  expect(await screen.findByText("고른 제보가 없어요.")).toBeInTheDocument();
  expect(screen.getByLabelText("상태")).toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "관리 홈으로 돌아가기" }),
  ).not.toBeInTheDocument();
  first.unmount();
  wideScreen(false);
  show("/admin/reports/test-report?state=APPROVED");
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "제보 목록으로 돌아가기" }),
  ).toHaveAttribute("href", "/admin/reports?state=APPROVED");
  expect(screen.getAllByRole("link", { name: /돌아가기/ })).toHaveLength(1);
  expect(screen.queryByLabelText("상태")).not.toBeInTheDocument();
});

it("제보 내용은 혼합을 국내산으로 보이게 하지 않고 나라 이름을 함께 적는다", async () => {
  const pending = report();
  delete pending.restaurantId;
  delete pending.submission!.restaurantId;
  pending.submission!.newRestaurant = {
    name: "가상 테스트 가게",
    address: "테스트 주소",
    latitude: 37.5,
    longitude: 127,
  };
  vi.mocked(getReport).mockResolvedValue(pending);
  show("/admin/reports/test-report");
  // 장소 ID가 없는 제보는 지도에서 위치만 골라 접수하던 때의 것이다.
  expect(await screen.findByText("위치만 고른 예전 제보")).toBeInTheDocument();
  expect(screen.getByText("위치 미리보기")).toBeInTheDocument();
  expect(screen.getByText("위도 37.50000, 경도 127.00000")).toBeInTheDocument();
  const mixed = (await screen.findByRole("rowheader", { name: "고춧가루" }))
    .parentElement!;
  expect(mixed).toHaveTextContent("혼합 (대한민국, 중국)");
  expect(mixed).toHaveTextContent("고춧가루: 국내산, 중국산");
  expect(screen.getByText("아직 검토한 적이 없어요.")).toBeInTheDocument();
  expect(getRestaurant).not.toHaveBeenCalled();
});

it("검색으로 고른 가게 제보는 카카오맵에서 가게를 확인할 수 있게 한다", async () => {
  const pending = report();
  delete pending.restaurantId;
  delete pending.submission!.restaurantId;
  pending.submission!.newRestaurant = {
    name: "가상 테스트 가게",
    address: "테스트 주소",
    latitude: 37.5,
    longitude: 127,
    placeId: "12345",
  };
  vi.mocked(getReport).mockResolvedValue(pending);
  show("/admin/reports/test-report");
  expect(await screen.findByText("검색한 새 가게 제보")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "카카오맵에서 가게 확인하기" }),
  ).toHaveAttribute("href", "https://place.map.kakao.com/12345");
});

it("승인은 필수 확인과 사유가 없으면 보내지 않고, 팝업에서 확인한 뒤에만 보낸다", async () => {
  vi.mocked(getReport).mockResolvedValue(report());
  vi.mocked(sendReport).mockRejectedValue(new ApiError(409));
  show("/admin/reports/test-report");
  const actor = userEvent.setup();
  expect(await screen.findByLabelText("보완 요청")).toBeChecked();
  await actor.click(screen.getByLabelText("승인"));
  await actor.click(screen.getByRole("button", { name: "검수 결과 반영" }));
  expect(await formAlert()).toHaveTextContent(
    "반영하지 못했어요. 빨갛게 표시한 곳을 확인해 주세요.",
  );
  const check = screen.getByRole("checkbox", { name: /품목과 용도에 해당/ });
  expect(check).toHaveAccessibleDescription(
    "승인하려면 이 확인에 체크해 주세요.",
  );
  expect(check).toHaveFocus();
  expect(screen.getByLabelText("검수 사유")).toBeInvalid();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sendReport).not.toHaveBeenCalled();

  await actor.click(check);
  await actor.selectOptions(
    screen.getByLabelText("공개에 반영할 메뉴와 용도"),
    "scope-1",
  );
  expect(
    screen.queryByRole("option", { name: /김치찌개/ }),
  ).not.toBeInTheDocument();
  await actor.click(screen.getByRole("checkbox", { name: /사진 2에/ }));
  await actor.type(screen.getByLabelText("검수 사유"), "표시판 사진 확인");
  await actor.click(screen.getByRole("button", { name: "검수 결과 반영" }));
  const dialog = screen.getByRole("dialog", { name: "이 제보를 승인할까요?" });
  expect(dialog).toHaveTextContent("사진 2도 함께 공개돼요.");
  expect(sendReport).not.toHaveBeenCalled();
  await actor.click(within(dialog).getByRole("button", { name: "승인하기" }));
  await screen.findByText(/다른 관리자가 이 제보를 먼저 처리했어요/);
  expect(await formAlert()).toHaveTextContent(
    "다른 관리자가 이 제보를 먼저 처리했어요. 최신 내용을 다시 확인해 주세요.",
  );
  expect(sendReport).toHaveBeenCalledWith(
    "/api/v1/admin/reports/test-report/reviews",
    "POST",
    {
      expectedVersion: 3,
      decision: "APPROVED",
      reason: "표시판 사진 확인",
      locationReviewed: false,
      kimchiReviewed: true,
      privacyReviewedMediaIds: ["photo-2"],
      approvedScopeId: "scope-1",
    },
  );
  expect(screen.getByLabelText("검수 사유")).toHaveValue("표시판 사진 확인");
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  await actor.click(
    screen.getByRole("button", { name: "최신 내용 다시 확인" }),
  );
  expect(getReport).toHaveBeenCalledTimes(2);
});

it("보완 요청은 팝업 없이 보내고 끝나면 알림 띠로 알린다", async () => {
  vi.mocked(getReport).mockResolvedValue(report());
  vi.mocked(sendReport).mockResolvedValue(report({ state: "NEEDS_MORE_INFO" }));
  show("/admin/reports/test-report");
  const actor = userEvent.setup();
  await actor.type(
    await screen.findByLabelText("보완을 요청하는 이유"),
    "표시판이 흐려서 다시 찍어 주세요.",
  );
  vi.mocked(getReport).mockResolvedValue(
    report({
      state: "NEEDS_MORE_INFO",
      version: 4,
      reviews: [
        {
          decision: "NEEDS_MORE_INFO",
          reason: "표시판이 흐려서 다시 찍어 주세요.",
          createdAt: "2026-12-10T01:00:00Z",
        },
      ],
    }),
  );
  await actor.click(screen.getByRole("button", { name: "검수 결과 반영" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "검수 결과를 반영했어요.",
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(sendReport).toHaveBeenCalledWith(
    "/api/v1/admin/reports/test-report/reviews",
    "POST",
    expect.objectContaining({
      decision: "NEEDS_MORE_INFO",
      privacyReviewedMediaIds: [],
    }),
  );
  expect(await screen.findByText(/보완을 요청한 제보예요/)).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "검수 결과 반영" }),
  ).not.toBeInTheDocument();
});

it("이름과 주소가 같은 가게가 있어 승인이 거절되면 먼저 처리됐다고 하지 않고 기존 가게를 확인하라고 알린다", async () => {
  const pending = report();
  delete pending.restaurantId;
  vi.mocked(getReport).mockResolvedValue(pending);
  vi.mocked(sendReport).mockRejectedValue(
    new ApiError(409, "RESTAURANT_MATCH_REQUIRED"),
  );
  show("/admin/reports/test-report");
  const actor = userEvent.setup();
  await actor.click(await screen.findByLabelText("승인"));
  for (const check of screen.getAllByRole("checkbox", { name: /\(필수\)/ }))
    await actor.click(check);
  await actor.type(screen.getByLabelText("검수 사유"), "표시판 사진 확인");
  await actor.click(screen.getByRole("button", { name: "검수 결과 반영" }));
  await actor.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "승인하기",
    }),
  );
  await screen.findByText(/같은 가게로 보이는 곳이 이미 있어서/);
  expect(await formAlert()).toHaveTextContent("새 가게로 승인할 수 없어요.");
  expect(screen.queryByText(/먼저 처리했어요/)).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "최신 내용 다시 확인" }),
  ).toHaveClass("text-button");
});

it.each([
  [429, "요청이 몰리고 있어요. 잠시 후 다시 시도해 주세요."],
  [400, "반영하지 못했어요. 검수 결과와 필수 확인"],
  [503, "제대로 처리됐는지 확인하지 못했어요."],
])(
  "서버가 %i로 거절하면 적은 내용을 두고 까닭을 알린다",
  async (status, text) => {
    vi.mocked(getReport).mockResolvedValue(report());
    vi.mocked(sendReport).mockRejectedValue(new ApiError(status));
    show("/admin/reports/test-report");
    const actor = userEvent.setup();
    await actor.click(await screen.findByLabelText("반려"));
    await actor.type(screen.getByLabelText("반려하는 이유"), "다른 가게 사진");
    await actor.click(screen.getByRole("button", { name: "검수 결과 반영" }));
    await actor.click(
      within(
        screen.getByRole("dialog", { name: "이 제보를 반려할까요?" }),
      ).getByRole("button", { name: "반려하기" }),
    );
    expect(await screen.findByText(new RegExp(text))).toBeInTheDocument();
    expect(await formAlert()).toHaveTextContent(text);
    expect(screen.getByLabelText("반려하는 이유")).toHaveValue(
      "다른 가게 사진",
    );
  },
);

it("이미 승인한 제보는 양식 대신 고칠 곳을 알려 준다", async () => {
  vi.mocked(getReport).mockResolvedValue(
    report({
      state: "APPROVED",
      reviews: [
        {
          decision: "APPROVED",
          reason: "표시판 사진 확인",
          createdAt: "2026-12-10T05:05:00Z",
        },
      ],
    }),
  );
  show("/admin/reports/test-report");
  expect(await screen.findByText(/이미 처리한 제보예요/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "가게 정보 정정으로 가기" }),
  ).toHaveAttribute("href", "/admin/restaurants/test-shop");
  expect(
    screen.getByRole("link", { name: "공개된 가게 상세 보기" }),
  ).toHaveAttribute("href", "/restaurants/test-shop");
  expect(screen.getByText("표시판 사진 확인")).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "검수 결과 반영" }),
  ).not.toBeInTheDocument();
});
