import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member, wideScreen } from "../test/admin";
import { getMatch, getMatches, reviewMatch, type MatchDetail } from "./api";
import { MatchesPage } from "./MatchesPage";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  authenticatedFetch: vi.fn(),
}));
vi.mock("./api", () => ({
  getMatch: vi.fn(),
  getMatches: vi.fn(),
  reviewMatch: vi.fn(),
}));
const match = (more: Partial<MatchDetail> = {}): MatchDetail => ({
  id: "review",
  version: 3,
  state: "PENDING",
  sourceName: "가상 공공 자료",
  externalId: "EX-1",
  name: "가상 테스트 지점",
  address: "테스트 주소",
  latitude: 37.5,
  longitude: 127,
  observedAt: "2026-12-15T00:00:00Z",
  candidates: [
    {
      id: "candidate",
      name: "가상 테스트 후보",
      address: "테스트 주소",
      latitude: 37.5,
      longitude: 127,
    },
    { id: "second", name: "가상 둘째 후보", address: "다른 주소" },
  ],
  ...more,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
  vi.mocked(getMatches).mockResolvedValue([
    {
      id: "review",
      sourceId: "source",
      sourceName: "가상 공공 자료",
      externalId: "EX-1",
      name: "가상 테스트 지점",
      address: "테스트 주소",
      reviewable: true,
    },
  ]);
  vi.mocked(getMatch).mockResolvedValue(match());
});
afterEach(() => vi.unstubAllGlobals());
const show = (at = "/admin/matches") =>
  renderAdmin(<MatchesPage />, "/admin/matches/:id?", at);

it("일반 회원에게는 매칭을 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(getMatches).not.toHaveBeenCalled();
});

it("수집한 가게 자료가 없는 후보는 고를 수 없는 줄로 보여 주고 까닭을 적는다", async () => {
  vi.mocked(getMatches).mockResolvedValue([
    {
      sourceId: "source",
      sourceName: "가상 공공 자료",
      externalId: "legacy",
      reviewable: false,
    },
  ]);
  show();
  expect(await screen.findByText("가게 자료 없음")).toBeInTheDocument();
  expect(screen.getByText("확정할 수 없음")).toHaveClass("status-badge");
  expect(
    screen.getByText(/수집한 가게 자료가 없으면 확정할 수 없어요/),
  ).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /가게 자료 없음/ })).toBeNull();
  expect(getMatch).not.toHaveBeenCalled();
});

it("검토할 매칭이 없으면 그렇다고 알리고, 못 불러오면 다시 시도를 준다", async () => {
  vi.mocked(getMatches).mockRejectedValueOnce(new ApiError(503));
  show();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "매칭 목록을 불러오지 못했어요.",
  );
  vi.mocked(getMatches).mockResolvedValue([]);
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "다시 시도" }));
  expect(
    await screen.findByText("검토할 가게 매칭이 없어요."),
  ).toBeInTheDocument();
});

it("넓은 화면은 수집한 자료와 후보를 표로 견주고 없는 좌표를 없음이라고 적는다", async () => {
  wideScreen();
  show("/admin/matches/review");
  expect(
    await screen.findByRole("heading", { name: "가상 테스트 지점" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText("검토 대기 1건. 한 번에 50개까지 보여요."),
  ).toBeInTheDocument();
  expect(screen.getByText("EX-1")).toBeInTheDocument();
  const row = screen.getByRole("rowheader", { name: "좌표" }).parentElement!;
  const cells = within(row).getAllByRole("cell");
  expect(cells.map((cell) => cell.textContent)).toEqual([
    "37.50000, 127.00000",
    "37.50000, 127.00000",
    "없음",
  ]);
  expect(cells[1]).toHaveClass("is-strong");
  expect(cells[2]).toHaveClass("is-dim");
  expect(
    screen.getByRole("radio", { name: /후보 2와 같은 가게예요/ }),
  ).toBeInTheDocument();
});

it.each(["MATCHED", "DISTINCT"] as const)(
  "%s 결정은 팝업에서 확인한 뒤 조회한 버전과 함께 보내고 충돌하면 고른 것을 둔다",
  async (decision) => {
    vi.mocked(reviewMatch).mockRejectedValue(new ApiError(409));
    show("/admin/matches/review");
    const actor = userEvent.setup();
    await actor.click(
      await screen.findByRole("button", { name: "비교 결과 반영" }),
    );
    expect(screen.getByText("결정을 하나 골라 주세요.")).toBeInTheDocument();
    expect(
      screen.getByText("비교한 근거와 결정 이유를 적어 주세요."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const radio = screen.getByRole("radio", {
      name:
        decision === "MATCHED"
          ? /후보 1과 같은 가게예요/
          : /다른 가게예요. 수집한 자료로 새 가게를 만들어요/,
    });
    await actor.click(radio);
    await actor.type(
      screen.getByLabelText("비교한 근거와 결정 이유"),
      "테스트 지점 주소 비교",
    );
    await actor.click(screen.getByRole("button", { name: "비교 결과 반영" }));
    const dialog = screen.getByRole("dialog", {
      name:
        decision === "MATCHED" ? "후보 1에 연결할까요?" : "새 가게로 만들까요?",
    });
    if (decision === "MATCHED")
      expect(dialog).toHaveTextContent(
        "연결하면 수집한 자료가 가상 테스트 후보에 붙어요.",
      );
    expect(reviewMatch).not.toHaveBeenCalled();
    await actor.click(
      within(dialog).getByRole("button", {
        name: decision === "MATCHED" ? "연결하기" : "새 가게 만들기",
      }),
    );
    expect(reviewMatch).toHaveBeenCalledWith("review", {
      expectedVersion: 3,
      decision,
      ...(decision === "MATCHED" ? { restaurantId: "candidate" } : {}),
      reason: "테스트 지점 주소 비교",
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "다른 관리자가 이 매칭을 먼저 검토했어요. 목록을 다시 확인해 주세요.",
    );
    expect(radio).toBeChecked();
    expect(screen.getByLabelText("비교한 근거와 결정 이유")).toHaveValue(
      "테스트 지점 주소 비교",
    );
  },
);

it("연결할 수 없는 후보라서 거절되면 먼저 검토됐다고 하지 않고 까닭을 알린다", async () => {
  vi.mocked(reviewMatch).mockRejectedValue(
    new ApiError(409, "RESTAURANT_SOURCE_CONFLICT"),
  );
  show("/admin/matches/review");
  const actor = userEvent.setup();
  await actor.click(
    await screen.findByRole("radio", { name: /후보 1과 같은 가게예요/ }),
  );
  await actor.type(
    screen.getByLabelText("비교한 근거와 결정 이유"),
    "주소 비교",
  );
  await actor.click(screen.getByRole("button", { name: "비교 결과 반영" }));
  await actor.click(
    within(screen.getByRole("dialog")).getByRole("button", {
      name: "연결하기",
    }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "고른 후보에 같은 출처의 다른 식별자가 있거나 공개된 가게가 아니라서 연결할 수 없어요.",
  );
});

it("반영이 끝나면 알림 띠에서 연결한 가게로 갈 수 있다", async () => {
  vi.mocked(reviewMatch).mockResolvedValue(
    match({ state: "MATCHED", restaurantId: "candidate", version: 4 }),
  );
  show("/admin/matches/review");
  const actor = userEvent.setup();
  await actor.click(
    await screen.findByRole("radio", { name: /후보 1과 같은 가게예요/ }),
  );
  await actor.type(
    screen.getByLabelText("비교한 근거와 결정 이유"),
    "주소와 좌표가 같아요.",
  );
  await actor.click(screen.getByRole("button", { name: "비교 결과 반영" }));
  vi.mocked(getMatch).mockResolvedValue(
    match({ state: "MATCHED", restaurantId: "candidate", version: 4 }),
  );
  await actor.click(screen.getByRole("button", { name: "연결하기" }));
  const toast = await screen.findByRole("status");
  expect(toast).toHaveTextContent("비교 결과를 반영했어요.");
  expect(
    await screen.findByText("이미 검토한 매칭이에요."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "비교 결과 반영" }),
  ).not.toBeInTheDocument();
  await actor.click(within(toast).getByRole("button", { name: "가게 보기" }));
  expect(await screen.findByLabelText("현재 주소")).toHaveTextContent(
    "/restaurants/candidate",
  );
});
