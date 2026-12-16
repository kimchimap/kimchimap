import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member, wideScreen } from "../test/admin";
import {
  correctOrigin,
  originDetail,
  originGroups,
  type Detail,
} from "./admin-api";
import { OriginAdminPage } from "./OriginAdminPage";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
}));
vi.mock("./admin-api", async (original) => ({
  ...(await original<typeof import("./admin-api")>()),
  originGroups: vi.fn(),
  originDetail: vi.fn(),
  correctOrigin: vi.fn(),
}));
const group = {
  scopeId: "test-scope",
  ingredientId: "test-ingredient",
  restaurantId: "test-shop",
  restaurantName: "가상 테스트 가게",
  scopeName: "반찬 김치",
  usage: "SIDE_DISH",
  ingredientName: "배추",
  status: "DISPUTED",
  version: 2,
};
const detail = (more: Partial<Detail> = {}): Detail => ({
  group,
  records: [
    {
      id: "domestic-record",
      classification: "DOMESTIC",
      originalExpression: "배추: 국내산",
      sourceName: "이용자 제보",
      evidenceKind: "SIGNBOARD_OBSERVATION",
      observedAt: "2026-11-20T00:00:00Z",
      reviewedAt: "2026-11-22T00:00:00Z",
      reportId: "test-report",
      withdrawn: false,
    },
    {
      id: "unknown-record",
      classification: "UNKNOWN",
      originalExpression: "김치(국산)",
      withdrawn: true,
      withdrawalReason: "다른 가게 사진",
    },
  ],
  corrections: [],
  ...more,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(originGroups).mockResolvedValue({
    items: [group],
    totalCount: 14,
    nextOffset: 1,
    truncated: false,
  });
  vi.mocked(originDetail).mockResolvedValue(detail());
});
afterEach(() => vi.unstubAllGlobals());
const show = (at = "/admin/origins") =>
  renderAdmin(
    <OriginAdminPage />,
    "/admin/origins/:scopeId?/:ingredientId?",
    at,
  );

it("일반 회원에게는 정정 목록을 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(originGroups).not.toHaveBeenCalled();
});

it("상충 판정부터 보여 주고 가게 이름과 공개 판정으로 좁혀 다시 묻는다", async () => {
  show();
  const row = await screen.findByRole("link", { name: /가상 테스트 가게/ });
  expect(originGroups).toHaveBeenCalledWith(
    "DISPUTED",
    "",
    0,
    expect.any(AbortSignal),
  );
  expect(row).toHaveAttribute(
    "href",
    "/admin/origins/test-scope/test-ingredient",
  );
  expect(within(row).getByText("상충, 검토 필요")).toHaveClass("status-badge");
  expect(
    screen.getByText("상충해서 검토가 필요한 판정 14건 가운데 1건"),
  ).toBeInTheDocument();
  const actor = userEvent.setup();
  await actor.type(screen.getByLabelText("가게 이름으로 찾기"), "100%_국밥");
  await waitFor(() =>
    expect(originGroups).toHaveBeenLastCalledWith(
      "DISPUTED",
      "100%_국밥",
      0,
      expect.any(AbortSignal),
    ),
  );
  vi.mocked(originGroups).mockResolvedValue({
    items: [],
    totalCount: 0,
    truncated: false,
  });
  await actor.selectOptions(screen.getByLabelText("공개 판정"), "CURRENT");
  expect(
    await screen.findByText("이 판정에 해당하는 원산지가 없어요."),
  ).toBeInTheDocument();
  expect(originGroups).toHaveBeenLastCalledWith(
    "CURRENT",
    "100%_국밥",
    0,
    expect.any(AbortSignal),
  );
  expect(
    screen.getByText("가게 이름이나 공개 판정을 바꿔서 다시 찾아보세요."),
  ).toBeInTheDocument();
});

it("다른 화면에서 가게 이름을 달고 오면 그 이름으로 모든 판정을 찾는다", async () => {
  wideScreen();
  show(`/admin/origins?status=&name=${encodeURIComponent("가상 테스트")}`);
  await screen.findByRole("link", { name: "가상 테스트 가게" });
  expect(originGroups).toHaveBeenCalledWith(
    "",
    "가상 테스트",
    0,
    expect.any(AbortSignal),
  );
  expect(screen.getByLabelText("가게 이름으로 찾기")).toHaveValue(
    "가상 테스트",
  );
  expect(screen.getByLabelText("공개 판정")).toHaveValue("");
  expect(screen.getByText("고른 원산지가 없어요.")).toBeInTheDocument();
  expect(
    screen.getByRole("columnheader", { name: "재료" }),
  ).toBeInTheDocument();
});

it("목록을 불러오지 못하면 다시 시도할 수 있다", async () => {
  vi.mocked(originGroups).mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "원산지 목록을 불러오지 못했어요.",
  );
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByRole("link", { name: /가상 테스트 가게/ }),
  ).toBeInTheDocument();
});

it("근거 기록은 품목, 용도, 날짜, 근거를 남기고 미확인을 국내산처럼 보이게 하지 않는다", async () => {
  show("/admin/origins/test-scope/test-ingredient");
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(screen.getByText("반찬 김치")).toBeInTheDocument();
  expect(screen.getByText("반찬용")).toBeInTheDocument();
  expect(screen.getByText("배추: 국내산")).toBeInTheDocument();
  expect(screen.getByText("원산지 표시판 관찰")).toBeInTheDocument();
  expect(screen.getByText("2026. 11. 20.")).toBeInTheDocument();
  expect(screen.getByText("2026. 11. 22.")).toBeInTheDocument();
  const withdrawn = screen.getByText("김치(국산)").closest(".admin-card")!;
  expect(withdrawn).toHaveTextContent("철회한 이유: 다른 가게 사진");
  expect(withdrawn).toHaveTextContent("미확인");
  expect(withdrawn).not.toHaveTextContent("국내산");
  expect(within(withdrawn as HTMLElement).queryByRole("checkbox")).toBeNull();
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  expect(
    screen.getByRole("link", { name: "제보와 증빙 사진 보기" }),
  ).toHaveAttribute("href", "/admin/reports/test-report?state=");
  expect(
    screen.getByRole("link", { name: "원산지 목록으로 돌아가기" }),
  ).toHaveAttribute("href", "/admin/origins");
});

it("철회는 기록과 사유를 골라야 하고, 팝업에서 확인한 뒤 보내며 충돌하면 고른 것을 둔다", async () => {
  vi.mocked(correctOrigin).mockRejectedValue(new ApiError(409));
  show("/admin/origins/test-scope/test-ingredient");
  const actor = userEvent.setup();
  await actor.click(
    await screen.findByRole("button", { name: "고른 기록 철회하고 다시 판정" }),
  );
  expect(screen.getByRole("alert")).toHaveTextContent(
    "철회하지 못했어요. 빨갛게 표시한 곳을 확인해 주세요.",
  );
  expect(
    screen.getByText("철회할 기록을 하나 이상 골라 주세요."),
  ).toBeInTheDocument();
  expect(correctOrigin).not.toHaveBeenCalled();
  await actor.click(screen.getByRole("checkbox", { name: /이 기록 철회/ }));
  await actor.type(
    screen.getByLabelText("정정 사유와 확인한 근거"),
    "표시판이 바뀌기 전 기록",
  );
  await actor.click(
    screen.getByRole("button", { name: "고른 기록 철회하고 다시 판정" }),
  );
  const dialog = screen.getByRole("dialog", {
    name: "고른 기록 1개를 철회할까요?",
  });
  expect(correctOrigin).not.toHaveBeenCalled();
  await actor.click(within(dialog).getByRole("button", { name: "철회하기" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "그사이 근거 기록이 바뀌었어요. 최신 근거를 다시 확인하고 철회할 기록을 다시 골라 주세요.",
  );
  expect(correctOrigin).toHaveBeenCalledWith({
    scopeId: "test-scope",
    ingredientId: "test-ingredient",
    expectedVersion: 2,
    withdrawRecordIds: ["domestic-record"],
    reason: "표시판이 바뀌기 전 기록",
  });
  expect(screen.getByLabelText("정정 사유와 확인한 근거")).toHaveValue(
    "표시판이 바뀌기 전 기록",
  );
  expect(screen.getByRole("checkbox", { name: /이 기록 철회/ })).toBeChecked();
});

it("철회가 끝나면 몇 개를 철회했는지 알림 띠로 알린다", async () => {
  const after = detail({
    group: { ...group, status: "UNAVAILABLE", version: 3 },
    records: [{ ...detail().records![0]!, withdrawn: true }],
    corrections: [
      {
        id: "c1",
        createdAt: "2026-12-12T00:00:00Z",
        reason: "표시판이 바뀌기 전 기록",
      },
    ],
  });
  vi.mocked(correctOrigin).mockResolvedValue(after);
  show("/admin/origins/test-scope/test-ingredient");
  const actor = userEvent.setup();
  await actor.click(
    await screen.findByRole("checkbox", { name: /이 기록 철회/ }),
  );
  await actor.type(
    screen.getByLabelText("정정 사유와 확인한 근거"),
    "표시판이 바뀌기 전 기록",
  );
  await actor.click(
    screen.getByRole("button", { name: "고른 기록 철회하고 다시 판정" }),
  );
  vi.mocked(originDetail).mockResolvedValue(after);
  await actor.click(screen.getByRole("button", { name: "철회하기" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "기록 1개를 철회하고 다시 판정했어요.",
  );
});
