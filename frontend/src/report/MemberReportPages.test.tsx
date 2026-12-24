import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Link, MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { authenticatedFetch, sessionSnapshot } from "../auth/session";
import { TestRouter } from "../test/router";
import {
  getCatalogs,
  getReport,
  getReports,
  reportError,
  sendReport,
  type Report,
} from "./api";
import { MemberReportDetailPage, NewReportPage } from "./MemberReportPages";
import { MyPage } from "../mypage/MyPage";
import { ClaimEditor } from "./ClaimEditor";
import { placeReportPath } from "./place";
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
const cabbage = "00000000-0000-4000-8000-000000000001";
const pepper = "00000000-0000-4000-8000-000000000002";
const member = {
  status: "authenticated" as const,
  member: { id: "test-member", role: "USER" as const },
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "anonymous",
    member: null,
  });
  vi.mocked(getReports).mockReset();
  vi.mocked(getCatalogs).mockResolvedValue({
    ingredients: [
      { id: cabbage, name: "배추" },
      { id: pepper, name: "고춧가루" },
      { id: "test-rice", name: "쌀" },
    ],
    countries: [
      { code: "KR", name: "대한민국" },
      { code: "CN", name: "중국" },
    ],
  });
  // 사진 올리기는 식별자를 돌려주고, 비공개 사진 미리보기는 실패시켜 글자만 남긴다.
  vi.mocked(authenticatedFetch).mockImplementation((_, options) =>
    options?.method === "POST"
      ? Promise.resolve(
          new Response(JSON.stringify({ id: "test-media" }), { status: 201 }),
        )
      : Promise.reject(new ApiError(404)),
  );
});
function withClient(children: ReactNode) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {children}
    </QueryClientProvider>
  );
}
function show() {
  return render(
    withClient(
      <MemoryRouter>
        <MyPage tab="reports" />
      </MemoryRouter>,
    ),
  );
}
// 새 가게는 지도에서 검색해 고른 가게로만 제보한다.
const searchedPlace = {
  placeId: "12345",
  name: "가상 테스트 & 보쌈",
  address: "서울 테스트구 테스트로 2",
  latitude: 37.51,
  longitude: 127.01,
  phone: "02-123-4567",
};
function showForm(path = placeReportPath(searchedPlace)) {
  return render(
    withClient(
      <TestRouter initialEntries={[path]}>
        <NewReportPage />
        <Link to="/elsewhere">다른 화면</Link>
      </TestRouter>,
    ),
  );
}
function showDetail(report: Report) {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  vi.mocked(getReport).mockResolvedValue(report);
  return render(
    withClient(
      <TestRouter initialEntries={["/reports/test-report"]}>
        <MemberReportDetailPage />
      </TestRouter>,
    ),
  );
}
const report = (state: string, more: Partial<Report> = {}): Report => ({
  id: "test-report",
  restaurantId: "test-restaurant",
  restaurantName: "가상 테스트 가게",
  restaurantAddress: "테스트 주소",
  state,
  version: 4,
  createdAt: "2026-12-15T06:24:00Z",
  submission: {
    restaurantId: "test-restaurant",
    scopeName: "배추김치",
    usage: "SIDE_DISH",
    observedOn: "2026-12-12",
    claims: [
      {
        ingredientId: cabbage,
        classification: "DOMESTIC",
        components: [{ kind: "DOMESTIC", countryCode: "KR" }],
        originalExpression: "배추: 국내산",
      },
      {
        ingredientId: pepper,
        classification: "MIXED",
        components: [
          { kind: "DOMESTIC", countryCode: "KR" },
          { kind: "IMPORTED_SPECIFIED", countryCode: "CN" },
        ],
        originalExpression: "고춧가루: 국내산, 중국산",
      },
    ],
    mediaIds: ["test-media"],
    publicationConsent: true,
  },
  reviews: [],
  ...more,
});

describe("제보 접근과 원산지 입력", () => {
  it("비로그인 제보 목록을 요청하지 않는다", () => {
    show();
    expect(screen.getByRole("link", { name: "로그인" })).toBeInTheDocument();
    expect(getReports).not.toHaveBeenCalled();
  });
  it("제보가 하나도 없을 때와 고른 상태에만 없을 때를 다르게 안내한다", async () => {
    vi.mocked(sessionSnapshot).mockReturnValue(member);
    vi.mocked(getReports).mockResolvedValue({ items: [] });
    show();
    expect(await screen.findByText("제보한 내용이 없어요")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "지도에서 제보 시작하기" }),
    ).toHaveAttribute("href", "/");
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("제보 상태"), "APPROVED");
    expect(getReports).toHaveBeenLastCalledWith(
      false,
      "APPROVED",
      undefined,
      expect.any(AbortSignal),
    );
    expect(
      await screen.findByText("‘승인’ 상태인 제보가 없어요"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "지도에서 제보 시작하기" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "전체 보기" }));
    expect(screen.getByLabelText("제보 상태")).toHaveValue("");
    expect(await screen.findByText("제보한 내용이 없어요")).toBeInTheDocument();
  });
  it("목록 줄에 가게 이름, 상태 이름표, 제보한 날을 따로 보여 준다", async () => {
    vi.mocked(sessionSnapshot).mockReturnValue(member);
    vi.mocked(getReports).mockResolvedValue({
      items: [
        {
          id: "test-report",
          restaurantName: "가상 테스트 가게",
          state: "PENDING",
          createdAt: "2026-12-15T06:24:00Z",
        },
      ],
    });
    show();
    const row = await screen.findByRole("link", { name: /가상 테스트 가게/ });
    expect(row).toHaveAttribute("href", "/reports/test-report");
    expect(within(row).getByText("검토 대기")).toHaveClass("status-badge");
    expect(
      within(row).getByText("제보한 날 2026. 12. 15."),
    ).toBeInTheDocument();
    expect(row).not.toHaveTextContent("·");
    expect(row).not.toHaveTextContent("검수 대기");
  });
  it("목록을 불러오지 못하면 빈 목록으로 보이지 않게 하고 다시 시도할 수 있다", async () => {
    vi.mocked(sessionSnapshot).mockReturnValue(member);
    vi.mocked(getReports).mockRejectedValueOnce(new ApiError(503));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "제보를 불러오지 못했어요",
    );
    expect(screen.queryByText("제보한 내용이 없어요")).not.toBeInTheDocument();
    vi.mocked(getReports).mockResolvedValue({ items: [] });
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("제보한 내용이 없어요")).toBeInTheDocument();
  });
  it("미확인과 국가 미표기 수입산을 별도로 입력한다", async () => {
    const changed = vi.fn();
    render(
      <ClaimEditor
        id="claim-0"
        value={{
          ingredientId: "test-ingredient",
          classification: "UNKNOWN",
          originalExpression: "확인하지 못함",
          components: [],
        }}
        ingredients={[{ id: "test-ingredient", name: "쌀" }]}
        countries={[{ code: "KR", name: "대한민국" }]}
        onChange={changed}
      />,
    );
    expect(
      screen.getByRole("option", { name: "수입산, 국가 미표기" }),
    ).toBeInTheDocument();
    await userEvent
      .setup()
      .selectOptions(
        screen.getByLabelText("원산지 구분"),
        "IMPORTED_UNSPECIFIED",
      );
    expect(changed).toHaveBeenCalledWith(
      expect.objectContaining({
        classification: "IMPORTED_UNSPECIFIED",
        components: [{ kind: "IMPORTED_UNSPECIFIED" }],
      }),
    );
  });
  it("충돌과 불명확한 네트워크 결과에 재검토를 안내한다", () => {
    expect(reportError(new ApiError(409))).toContain("최신 내용");
    expect(reportError(new Error())).toContain("목록을 확인");
  });
});

describe("원산지 제보 작성", () => {
  beforeEach(() => vi.mocked(sessionSnapshot).mockReturnValue(member));

  it("검색으로 고른 새 가게 제보는 기존 가게 조회 없이 가게 요약과 사진 입력을 제공한다", async () => {
    showForm();
    expect(
      await screen.findByRole("heading", { name: "가상 테스트 & 보쌈" }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("가게 이름")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("가게 주소")).not.toBeInTheDocument();
    expect(screen.queryByText(/위도/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("사진 고르기")).toBeInTheDocument();
    expect(screen.queryByLabelText("기존 품목 선택")).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "배추" })).toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: "쌀" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/업소/)).not.toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "식재료 추가" }));
    expect(screen.getByRole("button", { name: "식재료 추가" })).toBeDisabled();
  });
  it("검색으로 고른 가게는 이름과 주소를 적는 칸 없이 그대로 보낸다", async () => {
    vi.mocked(sendReport).mockResolvedValue({ id: "test-created" });
    const place = searchedPlace;
    showForm();
    const user = userEvent.setup();
    expect(
      await screen.findByRole("heading", { name: "가상 테스트 & 보쌈" }),
    ).toBeInTheDocument();
    expect(screen.getByText("서울 테스트구 테스트로 2")).toBeInTheDocument();
    expect(screen.getByText("02-123-4567")).toBeInTheDocument();
    expect(screen.queryByLabelText("가게 이름")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("가게 주소")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "카카오맵에서 이 가게 보기" }),
    ).toHaveAttribute("href", "https://place.map.kakao.com/12345");
    await user.type(
      screen.getByLabelText("메뉴 또는 제공 품목 이름"),
      "배추김치",
    );
    await user.type(
      screen.getByLabelText("표시판을 실제 확인한 날짜"),
      "2026-12-12",
    );
    await user.selectOptions(screen.getByLabelText("식재료"), cabbage);
    await user.selectOptions(screen.getByLabelText("원산지 구분"), "DOMESTIC");
    await user.type(screen.getByLabelText("표시판 원문"), "배추: 국내산");
    await user.upload(
      screen.getByLabelText("사진 고르기"),
      new File(["test-image"], "proof.png", { type: "image/png" }),
    );
    await screen.findByRole("button", { name: "1번째 사진 빼기" });
    await user.click(
      screen.getByRole("checkbox", { name: /공개하는 데 동의/ }),
    );
    await user.click(screen.getByRole("button", { name: "제보 제출" }));
    await vi.waitFor(() => expect(sendReport).toHaveBeenCalledTimes(1));
    expect(sendReport).toHaveBeenCalledWith(
      "/api/v1/reports",
      "POST",
      expect.objectContaining({ newRestaurant: place }),
      expect.any(String),
    );
  });
  it("가게를 고르지 않고 들어오면 검색해서 고르라고 안내한다", () => {
    showForm("/reports/new");
    expect(
      screen.getByText("제보할 가게를 먼저 골라 주세요"),
    ).toBeInTheDocument();
    expect(screen.getByText(/가게 이름을 검색해/)).toBeInTheDocument();
  });
  it("같은 식재료를 두 번 고르지 못하게 한다", async () => {
    showForm();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("식재료"), cabbage);
    await user.click(screen.getByRole("button", { name: "식재료 추가" }));
    const [first, second] = screen.getAllByLabelText("식재료");
    expect(second).toHaveFocus();
    expect(
      within(second!).getByRole("option", { name: "배추" }),
    ).toBeDisabled();
    expect(
      within(second!).getByRole("option", { name: "고춧가루" }),
    ).toBeEnabled();
    expect(within(first!).getByRole("option", { name: "배추" })).toBeEnabled();
  });
  it("빈 채로 제출하면 보내지 않고 칸마다 오류를 적으며 첫 칸으로 초점을 옮긴다", async () => {
    showForm();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "제보 제출" }));
    expect(sendReport).not.toHaveBeenCalled();
    // 가게 이름과 주소는 적는 칸이 없으므로 첫 칸은 메뉴 이름이다.
    const name = screen.getByLabelText("메뉴 또는 제공 품목 이름");
    expect(name).toHaveFocus();
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription("메뉴나 품목 이름을 적어 주세요.");
    expect(screen.queryByText("가게 이름을 적어 주세요.")).toBeNull();
    expect(
      screen.getByLabelText("표시판을 실제 확인한 날짜"),
    ).toHaveAccessibleDescription("표시판을 확인한 날짜를 골라 주세요.");
    expect(screen.getByLabelText("식재료")).toHaveAccessibleDescription(
      "식재료를 골라 주세요.",
    );
    expect(screen.getByLabelText("표시판 원문")).toHaveAccessibleDescription(
      "표시판에 적힌 글을 그대로 적어 주세요.",
    );
    expect(
      screen.getByText("표시판 사진을 1장 이상 올려 주세요."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("공개에 동의해야 제보할 수 있어요."),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "아직 채우지 않은 칸이 있어요. 표시된 칸을 확인하고 다시 제출해 주세요.",
      ),
    ).toBeInTheDocument();
    // 칸을 채우면 그 칸의 오류만 사라진다.
    await user.type(name, "배추김치");
    expect(name).not.toBeInvalid();
    expect(screen.getByLabelText("표시판 원문")).toBeInvalid();
  });
  it("혼합은 두 개 이상 골라야 하고 미확인을 국내산으로 바꿔 보내지 않는다", async () => {
    vi.mocked(sendReport).mockResolvedValue({ id: "test-created" });
    showForm();
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("메뉴 또는 제공 품목 이름"),
      "배추김치",
    );
    await user.type(
      screen.getByLabelText("표시판을 실제 확인한 날짜"),
      "2026-12-12",
    );
    await user.selectOptions(screen.getByLabelText("식재료"), cabbage);
    await user.selectOptions(screen.getByLabelText("원산지 구분"), "MIXED");
    await user.click(screen.getByLabelText("대한민국"));
    await user.type(
      screen.getByLabelText("표시판 원문"),
      "배추: 국내산, 중국산",
    );
    await user.upload(
      screen.getByLabelText("사진 고르기"),
      new File(["test-image"], "proof.png", { type: "image/png" }),
    );
    await screen.findByRole("button", { name: "1번째 사진 빼기" });
    await user.click(
      screen.getByRole("checkbox", { name: /공개하는 데 동의/ }),
    );
    await user.click(screen.getByRole("button", { name: "제보 제출" }));
    expect(sendReport).not.toHaveBeenCalled();
    expect(screen.getByText("두 개 이상 골라 주세요.")).toHaveClass(
      "field-error",
    );
    expect(screen.getByLabelText("대한민국")).toHaveFocus();
    await user.click(screen.getByLabelText("중국"));
    await user.selectOptions(screen.getByLabelText("원산지 구분"), "UNKNOWN");
    await user.click(screen.getByRole("button", { name: "제보 제출" }));
    await vi.waitFor(() => expect(sendReport).toHaveBeenCalledTimes(1));
    expect(sendReport).toHaveBeenCalledWith(
      "/api/v1/reports",
      "POST",
      expect.objectContaining({
        newRestaurant: searchedPlace,
        claims: [
          expect.objectContaining({
            ingredientId: cabbage,
            classification: "UNKNOWN",
            components: [],
          }),
        ],
        mediaIds: ["test-media"],
        publicationConsent: true,
      }),
      expect.any(String),
    );
  });
  it("서버가 거절하면 제출 단추 바로 위에 까닭을 알리고 적은 내용을 지우지 않는다", async () => {
    vi.mocked(sendReport).mockRejectedValue(new ApiError(429));
    showForm();
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("메뉴 또는 제공 품목 이름"),
      "배추김치",
    );
    await user.type(
      screen.getByLabelText("표시판을 실제 확인한 날짜"),
      "2026-12-12",
    );
    await user.selectOptions(screen.getByLabelText("식재료"), cabbage);
    await user.type(screen.getByLabelText("표시판 원문"), "확인하지 못함");
    await user.upload(
      screen.getByLabelText("사진 고르기"),
      new File(["test-image"], "proof.png", { type: "image/png" }),
    );
    await screen.findByRole("button", { name: "1번째 사진 빼기" });
    await user.click(
      screen.getByRole("checkbox", { name: /공개하는 데 동의/ }),
    );
    const submit = screen.getByRole("button", { name: "제보 제출" });
    await user.click(submit);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "요청이 몰리고 있어요. 잠시 후 다시 시도해 주세요.",
    );
    expect(alert.nextElementSibling).toBe(submit);
    expect(screen.getByLabelText("메뉴 또는 제공 품목 이름")).toHaveValue(
      "배추김치",
    );
  });
  it("적은 내용이 있으면 다른 화면으로 가기 전에 묻고, 계속 작성을 고르면 남는다", async () => {
    showForm();
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText("메뉴 또는 제공 품목 이름"),
      "배추김치",
    );
    await user.click(screen.getByRole("link", { name: "다른 화면" }));
    const dialog = screen.getByRole("dialog", {
      name: "작성하던 제보를 두고 나갈까요?",
    });
    expect(dialog).toHaveTextContent(
      "지금 나가면 적은 내용과 올린 사진이 사라져요.",
    );
    await user.click(within(dialog).getByRole("button", { name: "계속 작성" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("메뉴 또는 제공 품목 이름")).toHaveValue(
      "배추김치",
    );
  });
  it("아무것도 적지 않았으면 묻지 않고 보낸다", async () => {
    showForm();
    await screen.findByLabelText("메뉴 또는 제공 품목 이름");
    await userEvent
      .setup()
      .click(screen.getByRole("link", { name: "다른 화면" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("위치만 담긴 주소로는 새 가게 양식을 열지 않고 지도에서 검색하게 한다", () => {
    showForm("/reports/new?latitude=37.5665&longitude=126.978");
    expect(screen.queryByLabelText("가게 이름")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "제보 제출" })).toBeNull();
    expect(
      screen.getByText("제보할 가게를 먼저 골라 주세요"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "지도 화면에서 가게 이름을 검색해 고른 뒤 이 가게 제보하기를 누르면 돼요.",
      ),
    ).toBeInTheDocument();
  });
  it("범위 밖 좌표가 담긴 가게는 새 가게 양식을 열지 않고 지도로 보낸다", () => {
    showForm(
      placeReportPath({ ...searchedPlace, latitude: 127.01, longitude: 37.51 }),
    );
    expect(screen.queryByRole("button", { name: "제보 제출" })).toBeNull();
    expect(
      screen.getByText("제보할 가게를 먼저 골라 주세요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "지도로 가기" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});

describe("내 제보 상세", () => {
  it("값을 이름과 값으로 나눠 보여 주고 국내산이 아닌 원산지를 국내산처럼 보이게 하지 않는다", async () => {
    showDetail(report("PENDING"));
    expect(
      await screen.findByRole("heading", { name: "가상 테스트 가게" }),
    ).toBeInTheDocument();
    expect(screen.getByText("테스트 주소")).toBeInTheDocument();
    expect(
      screen.getByText("표시판을 확인한 날").nextElementSibling,
    ).toHaveTextContent("2026. 12. 12.");
    expect(screen.getByText("제보한 날").nextElementSibling).toHaveTextContent(
      "2026. 12. 15. 오후 3:24",
    );
    expect(
      screen.getByText(/관리자가 표시판 사진과 내용을 확인하고 있어요/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/실제 납품된 원산지를 검증한 건 아니에요/),
    ).not.toBeInTheDocument();
    const cards = screen
      .getAllByRole("listitem")
      .filter((item) => item.classList.contains("claim-card"));
    expect(cards).toHaveLength(2);
    expect(await within(cards[0]!).findByText("배추")).toBeInTheDocument();
    expect(cards[0]).toHaveClass("is-domestic");
    expect(within(cards[0]!).getByText("국내산")).toBeInTheDocument();
    expect(cards[1]).not.toHaveClass("is-domestic");
    expect(within(cards[1]!).getByText("혼합")).toBeInTheDocument();
    expect(within(cards[1]!).getByText("대한민국, 중국")).toBeInTheDocument();
    expect(screen.getByText("아직 검토한 기록이 없어요.")).toBeInTheDocument();
    expect(document.querySelector("main")).not.toHaveTextContent("·");
    expect(document.querySelector("main")).not.toHaveTextContent("업소");
  });
  it("승인된 제보에만 승인 범위 안내와 등록된 가게 링크를 보여 주고 고치기와 철회를 숨긴다", async () => {
    showDetail(
      report("APPROVED", {
        reviews: [
          {
            decision: "APPROVED",
            reason: "표시판을 확인했어요.",
            createdAt: "2026-12-16T01:00:00Z",
          },
        ],
      }),
    );
    expect(
      await screen.findByText(
        "표시판 제보를 검수해 승인한 거예요. 실제 납품된 원산지를 검증한 건 아니에요.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("승인한 날").nextElementSibling).toHaveTextContent(
      "2026. 12. 16.",
    );
    expect(
      screen.getByRole("link", { name: "등록된 가게 보기" }),
    ).toHaveAttribute("href", "/restaurants/test-restaurant");
    expect(screen.getByText("표시판을 확인했어요.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제보 고치기" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제보 철회" }),
    ).not.toBeInTheDocument();
  });
  it("보완 요청과 반려는 상태에 맞는 안내와 검토 이력의 까닭을 보여 준다", async () => {
    const { unmount } = showDetail(
      report("NEEDS_MORE_INFO", {
        reviews: [{ decision: "NEEDS_MORE_INFO", reason: "사진이 흐려요." }],
      }),
    );
    expect(
      await screen.findByText(/보완해 달라는 요청이 있어요/),
    ).toBeInTheDocument();
    expect(screen.getByText("사진이 흐려요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "제보 고치기" })).toBeEnabled();
    unmount();
    showDetail(report("REJECTED"));
    expect(await screen.findByText(/반려된 제보예요/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제보 고치기" }),
    ).not.toBeInTheDocument();
  });
  it("철회는 까닭을 적어야 하고 팝업에서 확인한 뒤에만 보내며 끝나면 알림 띠로 알린다", async () => {
    showDetail(report("PENDING"));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "제보 철회" }));
    const reason = screen.getByLabelText("철회 사유");
    expect(reason).toHaveFocus();
    expect(reason).toHaveAccessibleDescription("철회하는 까닭을 적어 주세요.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.type(reason, "잘못 올렸어요");
    await user.click(screen.getByRole("button", { name: "제보 철회" }));
    const dialog = screen.getByRole("dialog", { name: "제보를 철회할까요?" });
    expect(sendReport).not.toHaveBeenCalled();
    vi.mocked(sendReport).mockResolvedValue(report("WITHDRAWN"));
    vi.mocked(getReport).mockResolvedValue(report("WITHDRAWN", { version: 5 }));
    await user.click(within(dialog).getByRole("button", { name: "철회하기" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "제보를 철회했어요.",
    );
    expect(sendReport).toHaveBeenCalledWith(
      "/api/v1/reports/test-report/withdraw",
      "POST",
      { expectedVersion: 4, reason: "잘못 올렸어요" },
    );
    expect(
      await screen.findByText("내가 철회한 제보예요. 더 고칠 수 없어요."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제보 철회" }),
    ).not.toBeInTheDocument();
  });
  it("그사이 내용이 바뀌어 철회하지 못하면 무엇을 누를지 알려 준다", async () => {
    vi.mocked(sendReport).mockRejectedValue(new ApiError(409));
    showDetail(report("PENDING"));
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("철회 사유"), "잘못 올렸어요");
    await user.click(screen.getByRole("button", { name: "제보 철회" }));
    await user.click(screen.getByRole("button", { name: "철회하기" }));
    expect(
      await screen.findByText(
        "그사이 내용이 바뀌었어요. 아래 최신 내용 다시 확인을 누른 뒤 다시 철회해 주세요.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "제보 철회" })).toBeEnabled();
  });
  it("제보를 고치면 양식을 닫고 알림 띠로 알린다", async () => {
    showDetail(report("NEEDS_MORE_INFO", { restaurantId: undefined as never }));
    // 가게 정보는 로그인한 요청으로 읽는다.
    vi.mocked(authenticatedFetch).mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ id: "test-restaurant", name: "가상 테스트 가게" }),
        ),
      ),
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "제보 고치기" }),
    );
    expect(
      screen.getByRole("button", { name: "고치기 그만두기" }),
    ).toHaveAttribute("aria-expanded", "true");
    const text = await screen.findAllByLabelText("표시판 원문");
    await user.type(text[0]!, " (다시 확인)");
    vi.mocked(sendReport).mockResolvedValue(report("PENDING", { version: 5 }));
    vi.mocked(getReport).mockResolvedValue(report("PENDING", { version: 5 }));
    await user.click(screen.getByRole("button", { name: "고친 내용 제출" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "제보를 고쳤어요.",
    );
    expect(sendReport).toHaveBeenCalledWith(
      "/api/v1/reports/test-report",
      "PATCH",
      expect.objectContaining({ expectedVersion: 4 }),
    );
    expect(
      screen.queryByRole("button", { name: "고친 내용 제출" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "제보 고치기" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    vi.unstubAllGlobals();
  });
  it("위치만 골라 접수한 예전 제보는 고치기 대신 다시 제보하라고 안내하고 철회는 남긴다", async () => {
    const legacy = report("PENDING", { restaurantId: undefined as never });
    showDetail({
      ...legacy,
      submission: {
        ...legacy.submission!,
        restaurantId: undefined as never,
        newRestaurant: {
          name: "가상 테스트 가게",
          address: "테스트 주소",
          latitude: 37.5665,
          longitude: 126.978,
        } as never,
      },
    });
    expect(
      await screen.findByText(
        "지도에서 위치만 골라 접수한 예전 제보는 고칠 수 없어요. 철회한 뒤 가게를 검색해 다시 제보해 주세요.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "제보 고치기" }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("철회 사유")).toBeInTheDocument();
  });
  it("제보를 불러오지 못하면 다시 시도할 수 있다", async () => {
    vi.mocked(sessionSnapshot).mockReturnValue(member);
    vi.mocked(getReport).mockRejectedValueOnce(new ApiError(503));
    render(
      withClient(
        <TestRouter initialEntries={["/reports/test-report"]}>
          <MemberReportDetailPage />
        </TestRouter>,
      ),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "제보를 확인하지 못했어요",
    );
    vi.mocked(getReport).mockResolvedValue(report("REJECTED"));
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText(/반려된 제보예요/)).toBeInTheDocument();
  });
});
