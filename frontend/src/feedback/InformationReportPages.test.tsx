import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { authenticatedFetch, sessionSnapshot } from "../auth/session";
import {
  getReport,
  informationReportError,
  listReports,
  resolveReport,
  submitReport,
} from "./api";
import { getAdminRestaurant } from "../restaurant/admin-api";
import { ApiError, getRestaurant } from "../api/client";
import { TestRouter } from "../test/router";
import {
  InformationReportsPage,
  InformationReportDetailPage,
  NewInformationReportPage,
} from "./InformationReportPages";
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
  submitReport: vi.fn(),
}));
vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  getRestaurant: vi.fn(),
}));
vi.mock("../restaurant/admin-api", async (original) => ({
  ...(await original<typeof import("../restaurant/admin-api")>()),
  getAdminRestaurant: vi.fn(),
}));
const member = {
  status: "authenticated" as const,
  member: { id: "member", role: "USER" as const },
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
});
function show(admin = false, detail = false) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={["/reports/test-report"]}>
        <Routes>
          <Route
            path="/reports/:id"
            element={
              detail ? (
                <InformationReportDetailPage admin={admin} />
              ) : (
                <InformationReportsPage admin={admin} />
              )
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it("비로그인 사용자의 비공개 신고를 요청하지 않는다", () => {
  show();
  expect(screen.getByRole("link", { name: "로그인" })).toBeInTheDocument();
  expect(listReports).not.toHaveBeenCalled();
});
it("일반 회원에게 관리자 신고를 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "member", role: "USER" },
  });
  show(true);
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(listReports).not.toHaveBeenCalled();
});
it("내 신고 목록 상태 필터를 서버에 전달한다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "member", role: "USER" },
  });
  vi.mocked(listReports).mockResolvedValue({ items: [] });
  show();
  expect(
    await screen.findByRole("heading", { name: "내 신고" }),
  ).toBeInTheDocument();
  expect(await screen.findByText("신고한 내용이 없어요")).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "지도에서 가게 찾기" }),
  ).toHaveAttribute("href", "/");
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText("신고 상태"), "RESOLVED");
  expect(listReports).toHaveBeenLastCalledWith(
    false,
    "RESOLVED",
    undefined,
    expect.any(AbortSignal),
  );
  expect(
    await screen.findByText("‘처리 완료’ 상태인 신고가 없어요"),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "전체 보기" }));
  expect(screen.getByLabelText("신고 상태")).toHaveValue("");
});
it("내 신고 목록 줄에 가게 이름, 상태 이름표, 신고 유형, 신고한 날을 따로 보여 준다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  vi.mocked(listReports).mockResolvedValue({
    items: [
      {
        id: "test-issue",
        restaurantName: "가상 테스트 가게",
        category: "CLOSED",
        state: "PENDING",
        createdAt: "2026-12-15T06:24:00Z",
      },
    ],
  });
  show();
  const row = await screen.findByRole("link", { name: /가상 테스트 가게/ });
  expect(row).toHaveAttribute("href", "/information-reports/test-issue");
  expect(within(row).getByText("검토 대기")).toHaveClass("status-badge");
  expect(within(row).getByText("폐업했어요")).toBeInTheDocument();
  expect(within(row).getByText("신고한 날 2026. 12. 15.")).toBeInTheDocument();
  expect(row).not.toHaveTextContent("·");
});
it("내 신고 목록을 불러오지 못하면 다시 시도할 수 있다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  vi.mocked(listReports).mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "신고를 불러오지 못했어요",
  );
  vi.mocked(listReports).mockResolvedValue({ items: [] });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(await screen.findByText("신고한 내용이 없어요")).toBeInTheDocument();
});
it("신고 상세는 처리 결과와 처리한 날을 보여 주고 사진이 없으면 없다고 적는다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  vi.mocked(getReport).mockResolvedValue({
    id: "test-report",
    restaurantName: "가상 테스트 가게",
    category: "ORIGIN_CHANGED",
    state: "RESOLVED",
    version: 2,
    mediaIds: [],
    description: "첫 줄\n둘째 줄",
    createdAt: "2026-12-15T06:24:00Z",
    resolutionReason: "확인하고 고쳤어요.",
    resolvedAt: "2026-12-16T01:00:00Z",
  });
  show(false, true);
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(screen.getByText("처리 완료")).toHaveClass("status-badge");
  expect(screen.getByText("신고 유형").nextElementSibling).toHaveTextContent(
    "원산지가 달라요",
  );
  expect(screen.getByText("신고한 날").nextElementSibling).toHaveTextContent(
    "2026. 12. 15. 오후 3:24",
  );
  expect(screen.getByText(/첫 줄/)).toHaveClass("report-description");
  expect(screen.getByText("올린 사진이 없어요.")).toBeInTheDocument();
  expect(screen.getByText("확인하고 고쳤어요.")).toBeInTheDocument();
  expect(screen.getByText("처리한 날").nextElementSibling).toHaveTextContent(
    "2026. 12. 16. 오전 10:00",
  );
  expect(
    screen.queryByText(/관리자가 신고 내용을 확인하고 있어요/),
  ).not.toBeInTheDocument();
  expect(document.querySelector("main")).not.toHaveTextContent("·");
});
it("검토를 기다리는 신고 상세는 기다리는 중이라고 알린다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  vi.mocked(getReport).mockResolvedValue({
    id: "test-report",
    restaurantName: "가상 테스트 가게",
    category: "OTHER",
    state: "PENDING",
    version: 1,
    mediaIds: ["test-media"],
    description: "간판 이름이 달라요.",
  });
  vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(503));
  show(false, true);
  expect(
    await screen.findByText(/관리자가 신고 내용을 확인하고 있어요/),
  ).toBeInTheDocument();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "1번째 사진을 불러오지 못했어요.",
  );
  expect(screen.queryByText("처리 결과")).not.toBeInTheDocument();
});

function showForm(path = "/information-reports/new?restaurantId=test-shop") {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <TestRouter initialEntries={[path]}>
        <NewInformationReportPage />
        <Link to="/elsewhere">다른 화면</Link>
      </TestRouter>
    </QueryClientProvider>,
  );
}
it("신고 유형을 다섯 개의 라디오 단추로 고르고 가게 이름 아래에 주소를 보여 준다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    name: "가상 테스트 가게",
    address: "테스트 주소",
  });
  showForm();
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(screen.getByText("테스트 주소")).toBeInTheDocument();
  const group = screen.getByRole("group", { name: "신고 유형" });
  expect(
    within(group)
      .getAllByRole("radio")
      .map((radio) => radio.parentElement?.textContent),
  ).toEqual([
    "원산지가 달라요",
    "폐업했어요",
    "위치·주소가 달라요",
    "전화번호가 달라요",
    "다른 정보 오류",
  ]);
  expect(screen.getByRole("radio", { name: "원산지가 달라요" })).toBeChecked();
  expect(
    screen.getByRole("heading", { name: "증빙 사진" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("사진은 3장까지 올릴 수 있어요."),
  ).toBeInTheDocument();
  expect(document.querySelector("main")).not.toHaveTextContent("업소");
});
it("내용 없이 접수하면 보내지 않고 내용 칸에 오류를 적는다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    name: "가상 테스트 가게",
  });
  showForm();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "신고 접수" }));
  const description = screen.getByLabelText("어떤 정보가 다른가요?");
  expect(description).toHaveFocus();
  expect(description).toBeInvalid();
  expect(description).toHaveAccessibleDescription(
    /어떤 정보가 다른지 적어 주세요\.$/,
  );
  expect(submitReport).not.toHaveBeenCalled();
});
it("고른 유형과 적은 내용을 보내고, 거절되면 신고에 맞는 말로 알린다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    name: "가상 테스트 가게",
  });
  vi.mocked(submitReport).mockRejectedValue(new ApiError(400));
  showForm();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "폐업했어요" }));
  await user.type(
    screen.getByLabelText("어떤 정보가 다른가요?"),
    "문을 닫았어요.",
  );
  const submit = screen.getByRole("button", { name: "신고 접수" });
  await user.click(submit);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(
    "적은 내용과 내가 올린 사진인지 확인해 주세요.",
  );
  expect(alert).not.toHaveTextContent("메뉴");
  expect(alert.nextElementSibling).toBe(submit);
  expect(submitReport).toHaveBeenCalledWith(
    {
      restaurantId: "test-shop",
      category: "CLOSED",
      description: "문을 닫았어요.",
      mediaIds: [],
    },
    expect.any(String),
  );
  expect(screen.getByLabelText("어떤 정보가 다른가요?")).toHaveValue(
    "문을 닫았어요.",
  );
});
it("접수 오류 문구는 원산지 제보의 말을 빌려 쓰지 않는다", () => {
  expect(informationReportError(new ApiError(404))).toBe(
    "적은 내용과 내가 올린 사진인지 확인해 주세요.",
  );
  expect(informationReportError(new ApiError(401))).toContain("다시 로그인");
  expect(informationReportError(new ApiError(409))).toContain("목록을 확인");
});
it("적던 신고가 있으면 다른 화면으로 가기 전에 묻는다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    name: "가상 테스트 가게",
  });
  showForm();
  const user = userEvent.setup();
  await user.type(
    await screen.findByLabelText("어떤 정보가 다른가요?"),
    "문을 닫았어요.",
  );
  await user.click(screen.getByRole("link", { name: "다른 화면" }));
  expect(
    screen.getByRole("dialog", { name: "작성하던 신고를 두고 나갈까요?" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "나가기" }));
  expect(
    screen.queryByLabelText("어떤 정보가 다른가요?"),
  ).not.toBeInTheDocument();
});
it("가게를 고르지 않았거나 찾지 못하면 양식 대신 갈 곳을 알려 준다", async () => {
  const { unmount } = showForm("/information-reports/new");
  expect(
    screen.getByText("신고할 가게를 먼저 골라 주세요"),
  ).toBeInTheDocument();
  expect(getRestaurant).not.toHaveBeenCalled();
  unmount();
  vi.mocked(getRestaurant).mockRejectedValueOnce(new ApiError(404));
  showForm();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "신고할 가게를 찾지 못했어요",
  );
  expect(screen.getByRole("link", { name: "지도로 가기" })).toHaveAttribute(
    "href",
    "/",
  );
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "test-shop",
    name: "가상 테스트 가게",
  });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
});
it("관리자 처리 충돌은 대기 상태를 유지하고 최신 내용 확인을 안내한다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "admin", role: "ADMIN" },
  });
  vi.mocked(getReport).mockResolvedValue({
    id: "test-report",
    restaurantName: "가상 테스트 업소",
    category: "ORIGIN_CHANGED",
    state: "PENDING",
    version: 3,
    mediaIds: [],
    description: "표시 내용이 변경되었습니다.",
  });
  vi.mocked(resolveReport).mockRejectedValue(new ApiError(409));
  show(true, true);
  const user = userEvent.setup();
  await user.type(
    await screen.findByLabelText("확인 내용과 처리 사유"),
    "테스트 재확인",
  );
  await user.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("최신 내용");
  expect(resolveReport).toHaveBeenCalledWith("test-report", {
    expectedVersion: 3,
    decision: "DISMISSED",
    reason: "테스트 재확인",
  });
  expect(screen.getByText(/원산지가 달라요 · 검토 대기/)).toBeInTheDocument();
});

it("신고 처리와 폐업 정정을 같은 요청으로 전달한다", async () => {
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "admin", role: "ADMIN" },
  });
  vi.mocked(getReport).mockResolvedValue({
    id: "test-report",
    restaurantId: "shop",
    state: "PENDING",
    version: 2,
    category: "CLOSED",
    mediaIds: [],
  });
  vi.mocked(getAdminRestaurant).mockResolvedValue({
    id: "shop",
    version: 5,
    snapshot: {
      name: "테스트 가상 업소",
      address: "테스트 주소",
      businessStatus: "OPEN",
    },
  });
  vi.mocked(resolveReport).mockRejectedValue(new ApiError(409));
  show(true, true);
  const user = userEvent.setup();
  await user.selectOptions(
    await screen.findByLabelText("처리 결과"),
    "RESOLVED",
  );
  await user.click(screen.getByLabelText("업소 정보도 함께 정정"));
  await user.selectOptions(await screen.findByLabelText("영업 상태"), "CLOSED");
  await user.type(
    screen.getByLabelText("확인 내용과 처리 사유"),
    "폐업 현장 확인",
  );
  await user.click(screen.getByRole("button", { name: "신고 처리 반영" }));
  await screen.findByRole("alert");
  expect(resolveReport).toHaveBeenCalledWith(
    "test-report",
    expect.objectContaining({
      expectedVersion: 2,
      decision: "RESOLVED",
      restaurantCorrection: expect.objectContaining({
        expectedVersion: 5,
        businessStatus: "CLOSED",
        reason: "폐업 현장 확인",
      }),
    }),
  );
});
