import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, getRestaurant } from "../api/client";
import { sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member } from "../test/admin";
import {
  getDesignation,
  getDesignations,
  getDesignationSources,
  saveDesignation,
} from "./api";
import { DesignationsPage } from "./DesignationsPage";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
}));
vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  getRestaurant: vi.fn(),
}));
vi.mock("./api", () => ({
  getDesignation: vi.fn(),
  getDesignations: vi.fn(),
  getDesignationSources: vi.fn(),
  saveDesignation: vi.fn(),
}));
const existing = {
  id: "designation",
  version: 2,
  designation: {
    restaurantId: "restaurant",
    sourceId: "source",
    externalId: "test-external",
    schemeName: "테스트 지정",
    applicableItems: "반찬 김치",
    criteriaOriginal: "테스트 제도 기준",
    designatedOn: "2026-03-02",
    publiclyVisible: true,
  },
  history: [
    {
      version: 2,
      createdAt: "2026-12-05T01:30:00Z",
      reason: "만료일이 원문과 달라서 고쳤어요.",
    },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(getDesignationSources).mockResolvedValue([
    { id: "source", name: "가상 허가 출처" },
  ]);
  vi.mocked(getDesignations).mockResolvedValue([
    {
      id: "designation",
      restaurantId: "restaurant",
      restaurantName: "가상 테스트 가게",
      schemeName: "테스트 지정",
      publiclyVisible: true,
      sourceAllowed: true,
    },
    {
      id: "paused",
      restaurantId: "other",
      restaurantName: "가상 중단 가게",
      schemeName: "테스트 지정",
      publiclyVisible: true,
      sourceAllowed: false,
    },
  ]);
  vi.mocked(getDesignation).mockResolvedValue(existing);
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "restaurant",
    name: "가상 테스트 가게",
  });
});
const show = (at = "/admin/designations") =>
  renderAdmin(<DesignationsPage />, "/admin/designations/:id?", at);

it("일반 회원에게는 지정 정보를 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(getDesignations).not.toHaveBeenCalled();
  expect(getDesignationSources).not.toHaveBeenCalled();
});

it("허가된 출처가 없으면 출처도 등록 양식도 만들지 않는다", async () => {
  vi.mocked(getDesignationSources).mockResolvedValue([]);
  vi.mocked(getDesignations).mockResolvedValue([]);
  const first = show();
  expect(
    await screen.findByText(
      "지정 정보를 저장하고 다시 게시할 수 있는 출처가 아직 없어요.",
    ),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("등록된 지정 정보가 없어요."),
  ).toBeInTheDocument();
  first.unmount();
  show("/admin/designations?restaurantId=restaurant");
  expect(
    await screen.findByText(
      "지정 정보를 저장하고 다시 게시할 수 있는 출처가 아직 없어요.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "지정 정보 저장" }),
  ).not.toBeInTheDocument();
  expect(saveDesignation).not.toHaveBeenCalled();
});

it("지정 목록은 공개 상태를 이름표로 보여 주고 이용 조건 때문에 멈춘 것을 구분한다", async () => {
  show();
  const row = await screen.findByRole("link", { name: /가상 테스트 가게/ });
  expect(row).toHaveAttribute("href", "/admin/designations/designation");
  expect(within(row.closest("li, tr")!).getByText("공개")).toHaveClass(
    "status-badge",
  );
  expect(
    within(
      screen.getByRole("link", { name: /가상 중단 가게/ }).closest("li, tr")!,
    ).getByText("이용 조건에 따라 공개 중단"),
  ).toBeInTheDocument();
  expect(screen.getByText("가상 허가 출처")).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("업소");
});

it("고칠 때는 식별자를 그대로 두고, 취소일은 팝업에서 확인한 뒤 기존 버전과 함께 보낸다", async () => {
  vi.mocked(saveDesignation).mockRejectedValue(new ApiError(409));
  show("/admin/designations/designation");
  const actor = userEvent.setup();
  const reason = await screen.findByLabelText("확인하거나 바꾼 이유");
  expect(screen.getByLabelText("원천 지정 식별자")).toHaveAttribute("readonly");
  expect(screen.getByLabelText("허가된 출처")).toBeDisabled();
  expect(
    screen.getByText("만료일이 원문과 달라서 고쳤어요."),
  ).toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "지정 정보 저장" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "저장하지 못했어요. 빨갛게 표시한 곳을 확인해 주세요.",
  );
  expect(reason).toBeInvalid();
  await actor.type(screen.getByLabelText("취소일"), "2026-02-01");
  await actor.type(reason, "테스트 지정 취소 확인");
  await actor.click(screen.getByRole("button", { name: "지정 정보 저장" }));
  expect(screen.getByLabelText("취소일")).toHaveAccessibleDescription(
    "취소일은 지정일보다 뒤여야 해요.",
  );
  expect(saveDesignation).not.toHaveBeenCalled();
  await actor.clear(screen.getByLabelText("취소일"));
  await actor.type(screen.getByLabelText("취소일"), "2026-09-08");
  await actor.click(screen.getByRole("button", { name: "지정 정보 저장" }));
  const dialog = screen.getByRole("dialog", {
    name: "이 지정을 취소로 기록할까요?",
  });
  expect(saveDesignation).not.toHaveBeenCalled();
  await actor.click(
    within(dialog).getByRole("button", { name: "취소로 저장하기" }),
  );
  expect(saveDesignation).toHaveBeenCalledWith(
    { ...existing.designation, cancelledOn: "2026-09-08" },
    "테스트 지정 취소 확인",
    existing,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "그사이 다른 관리자가 이 지정 정보를 고쳤어요. 최신 내용을 다시 확인해 주세요.",
  );
  expect(reason).toHaveValue("테스트 지정 취소 확인");
});

it("가게 상세에서 넘어오면 그 가게의 새 지정을 적어 저장하고 저장한 지정으로 옮겨 간다", async () => {
  vi.mocked(getDesignations).mockResolvedValue([]);
  vi.mocked(saveDesignation).mockResolvedValue({ ...existing, id: "created" });
  show("/admin/designations?restaurantId=restaurant");
  const actor = userEvent.setup();
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeInTheDocument();
  expect(getDesignations).toHaveBeenCalledWith(
    "restaurant",
    expect.any(AbortSignal),
  );
  await actor.click(screen.getByRole("button", { name: "지정 정보 저장" }));
  expect(screen.getByLabelText("허가된 출처")).toBeInvalid();
  expect(saveDesignation).not.toHaveBeenCalled();
  await actor.selectOptions(screen.getByLabelText("허가된 출처"), "source");
  await actor.type(screen.getByLabelText("원천 지정 식별자"), "EX-1");
  await actor.type(screen.getByLabelText("제도 이름"), "테스트 지정");
  await actor.type(screen.getByLabelText("실제 적용 품목과 범위"), "반찬 김치");
  await actor.type(screen.getByLabelText("제도 기준 원문"), "기준 원문");
  await actor.type(
    screen.getByLabelText("확인하거나 바꾼 이유"),
    "협회 자료 확인",
  );
  await actor.click(screen.getByRole("button", { name: "지정 정보 저장" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "지정 정보를 저장했어요.",
  );
  await waitFor(() =>
    expect(getDesignation).toHaveBeenCalledWith(
      "created",
      expect.any(AbortSignal),
    ),
  );
  expect(saveDesignation).toHaveBeenCalledWith(
    expect.objectContaining({
      restaurantId: "restaurant",
      sourceId: "source",
      externalId: "EX-1",
      schemeName: "테스트 지정",
      applicableItems: "반찬 김치",
      criteriaOriginal: "기준 원문",
    }),
    "협회 자료 확인",
    undefined,
  );
});
