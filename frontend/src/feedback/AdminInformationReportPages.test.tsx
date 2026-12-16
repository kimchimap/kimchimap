import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { authenticatedFetch, sessionSnapshot } from "../auth/session";
import { getAdminRestaurant } from "../restaurant/admin-api";
import { admin, renderAdmin, user as member } from "../test/admin";
import { AdminInformationReportsPage } from "./AdminInformationReportPages";
import { getReport, listReports, resolveReport, type Detail } from "./api";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
  retrySession: vi.fn(),
}));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  listReports: vi.fn(),
  getReport: vi.fn(),
  resolveReport: vi.fn(),
}));
vi.mock("../restaurant/admin-api", async (original) => ({
  ...(await original<typeof import("../restaurant/admin-api")>()),
  getAdminRestaurant: vi.fn(),
}));
const report = (more: Partial<Detail> = {}): Detail => ({
  id: "test-report",
  restaurantId: "test-shop",
  restaurantName: "가상 테스트 가게",
  category: "CLOSED",
  state: "PENDING",
  version: 2,
  mediaIds: [],
  description: "문을 닫았어요.",
  createdAt: "2026-12-11T00:00:00Z",
  ...more,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(404));
  vi.mocked(getAdminRestaurant).mockResolvedValue({
    id: "test-shop",
    version: 5,
    snapshot: {
      name: "가상 테스트 가게",
      address: "테스트 주소",
      businessStatus: "OPEN",
      latitude: 37.5,
      longitude: 127,
      published: true,
    },
  });
});
const show = (at = "/admin/information-reports") =>
  renderAdmin(
    <AdminInformationReportsPage />,
    "/admin/information-reports/:id?",
    at,
  );

it("일반 회원에게는 오류 신고 목록을 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(listReports).not.toHaveBeenCalled();
});

it("검토 대기 신고를 건수, 유형, 신고한 날과 함께 보여 주고 상태를 바꿔 다시 묻는다", async () => {
  vi.mocked(listReports).mockResolvedValue({
    totalCount: 3,
    items: [
      {
        id: "test-report",
        restaurantName: "가상 테스트 가게",
        category: "CONTACT",
        state: "PENDING",
        createdAt: "2026-12-11T00:00:00Z",
      },
    ],
  });
  show();
  const row = await screen.findByRole("link", { name: /가상 테스트 가게/ });
  expect(row).toHaveAttribute("href", "/admin/information-reports/test-report");
  expect(within(row).getByText("전화번호가 달라요")).toBeInTheDocument();
  expect(within(row).getByText("신고한 날 2026. 12. 11.")).toBeInTheDocument();
  expect(within(row).getByText("검토 대기")).toHaveClass("status-badge");
  expect(screen.getByText("검토 대기 3건 가운데 1건")).toBeInTheDocument();
  expect(row).not.toHaveTextContent("·");
  vi.mocked(listReports).mockResolvedValue({ items: [], totalCount: 0 });
  await userEvent
    .setup()
    .selectOptions(screen.getByLabelText("상태"), "RESOLVED");
  expect(listReports).toHaveBeenLastCalledWith(
    true,
    "RESOLVED",
    undefined,
    expect.any(AbortSignal),
  );
  expect(
    await screen.findByText("이 상태의 오류 신고가 없어요."),
  ).toBeInTheDocument();
});

it("목록을 불러오지 못하면 다시 시도할 수 있고, 검토할 신고가 없으면 그렇다고 알린다", async () => {
  vi.mocked(listReports).mockRejectedValueOnce(new ApiError(500));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "오류 신고 목록을 불러오지 못했어요.",
  );
  vi.mocked(listReports).mockResolvedValue({ items: [], totalCount: 0 });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByText("검토할 오류 신고가 없어요."),
  ).toBeInTheDocument();
});

it("기각은 사유가 있어야 보내고, 충돌하면 적은 사유를 두고 최신 내용 확인을 안내한다", async () => {
  vi.mocked(getReport).mockResolvedValue(
    report({ category: "ORIGIN_CHANGED", version: 3 }),
  );
  vi.mocked(resolveReport).mockRejectedValue(new ApiError(409));
  show("/admin/information-reports/test-report");
  const actor = userEvent.setup();
  expect(await screen.findByLabelText("기각")).toBeChecked();
  expect(screen.getByText("원산지가 달라요")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "원산지 정정으로 가기" }),
  ).toHaveAttribute(
    "href",
    `/admin/origins?status=&name=${encodeURIComponent("가상 테스트 가게")}`,
  );
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "빨갛게 표시한 곳을 확인해 주세요.",
  );
  expect(screen.getByLabelText("확인한 내용과 처리 사유")).toHaveFocus();
  expect(resolveReport).not.toHaveBeenCalled();
  await actor.type(
    screen.getByLabelText("확인한 내용과 처리 사유"),
    "표시판을 다시 확인했어요.",
  );
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "다른 관리자가 이 신고를 먼저 처리했어요. 최신 내용을 다시 확인해 주세요.",
  );
  expect(resolveReport).toHaveBeenCalledWith("test-report", {
    expectedVersion: 3,
    decision: "DISMISSED",
    reason: "표시판을 다시 확인했어요.",
  });
  expect(screen.getByLabelText("확인한 내용과 처리 사유")).toHaveValue(
    "표시판을 다시 확인했어요.",
  );
  expect(screen.getAllByText("검토 대기")[0]).toHaveClass("status-badge");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("처리 완료와 폐업 정정은 팝업에서 확인한 뒤 한 요청으로 보내고 알림 띠로 알린다", async () => {
  vi.mocked(getReport).mockResolvedValue(report());
  vi.mocked(resolveReport).mockResolvedValue(report({ state: "RESOLVED" }));
  show("/admin/information-reports/test-report");
  const actor = userEvent.setup();
  await actor.click(await screen.findByLabelText("처리 완료"));
  expect(getAdminRestaurant).not.toHaveBeenCalled();
  await actor.click(screen.getByLabelText("가게 정보도 함께 정정"));
  await actor.selectOptions(
    await screen.findByLabelText("영업 상태"),
    "CLOSED",
  );
  await actor.type(
    screen.getByLabelText("확인한 내용과 처리 사유"),
    "폐업 현장 확인",
  );
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  ).toBeInvalid();
  expect(resolveReport).not.toHaveBeenCalled();
  await actor.click(
    screen.getByRole("checkbox", { name: /같은 가게의 정보인지 확인/ }),
  );
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  const dialog = screen.getByRole("dialog", {
    name: "신고를 처리하고 가게 정보를 고칠까요?",
  });
  expect(resolveReport).not.toHaveBeenCalled();
  vi.mocked(getReport).mockResolvedValue(
    report({
      state: "RESOLVED",
      resolutionReason: "폐업 현장 확인",
      resolvedAt: "2026-12-12T00:00:00Z",
    }),
  );
  await actor.click(within(dialog).getByRole("button", { name: "처리하기" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "신고 처리를 반영했어요.",
  );
  expect(resolveReport).toHaveBeenCalledWith(
    "test-report",
    expect.objectContaining({
      expectedVersion: 2,
      decision: "RESOLVED",
      reason: "폐업 현장 확인",
      restaurantCorrection: expect.objectContaining({
        expectedVersion: 5,
        businessStatus: "CLOSED",
        locationReviewed: true,
        reason: "폐업 현장 확인",
      }),
    }),
  );
  expect(
    await screen.findByRole("heading", { name: "처리 결과" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "신고 처리 반영" }),
  ).not.toBeInTheDocument();
});

it("가게 정보를 불러오지 못하면 함께 정정하지 못한다고 알리고 신고만 처리할 길을 남긴다", async () => {
  vi.mocked(getReport).mockResolvedValue(report());
  vi.mocked(getAdminRestaurant).mockRejectedValue(new ApiError(503));
  vi.mocked(resolveReport).mockResolvedValue(report({ state: "RESOLVED" }));
  show("/admin/information-reports/test-report");
  const actor = userEvent.setup();
  await actor.click(await screen.findByLabelText("처리 완료"));
  await actor.click(screen.getByLabelText("가게 정보도 함께 정정"));
  expect(
    await screen.findByText(
      "가게 정보를 불러오지 못해서 함께 정정할 수 없어요.",
    ),
  ).toBeInTheDocument();
  await actor.type(
    screen.getByLabelText("확인한 내용과 처리 사유"),
    "전화로 확인",
  );
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(resolveReport).not.toHaveBeenCalled();
  await actor.click(screen.getByLabelText("가게 정보도 함께 정정"));
  await actor.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(await screen.findByRole("status")).toBeInTheDocument();
  expect(resolveReport).toHaveBeenCalledWith("test-report", {
    expectedVersion: 2,
    decision: "RESOLVED",
    reason: "전화로 확인",
  });
});
