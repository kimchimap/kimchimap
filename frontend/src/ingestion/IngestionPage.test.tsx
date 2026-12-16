import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { sessionSnapshot } from "../auth/session";
import { admin, renderAdmin, user as member, wideScreen } from "../test/admin";
import { jobEnd, readAdmin, requestRun, type Job, type Source } from "./api";
import { IngestionPage } from "./IngestionPage";
vi.mock("../auth/session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
}));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  readAdmin: vi.fn(),
  requestRun: vi.fn(),
}));
const source = (more: Partial<Source> = {}): Source => ({
  id: "test-source",
  name: "테스트 소스",
  domesticQualificationSupported: true,
  collectionAllowed: true,
  republicationAllowed: true,
  adapterAvailable: true,
  scheduled: true,
  ...more,
});
const job = (more: Partial<Job> = {}): Job => ({
  id: "test-job",
  sourceId: "test-source",
  mode: "INCREMENTAL",
  status: "PARTIAL",
  requestedAt: "2026-12-14T18:00:00Z",
  updatedAt: "2026-12-14T18:09:00Z",
  readCount: 100,
  changedCount: 12,
  quarantinedCount: 1,
  nextPage: 3,
  ...more,
});
// 경로별 응답을 한곳에서 정한다.
function serve(data: {
  sources?: Source[];
  jobs?: Job[];
  events?: unknown;
  quarantines?: unknown;
}) {
  vi.mocked(readAdmin).mockImplementation(async (path) => {
    if (path === "sources") return data.sources ?? [];
    if (path === "jobs") return data.jobs ?? [];
    if (path.includes("/events")) return data.events ?? { items: [] };
    if (path.includes("/quarantines")) return data.quarantines ?? { items: [] };
    return (data.jobs ?? []).find((item) => path === `jobs/${item.id}`);
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sessionSnapshot).mockReturnValue(admin);
});
afterEach(() => vi.unstubAllGlobals());
const show = (at = "/admin/ingestion") =>
  renderAdmin(
    <IngestionPage />,
    [
      "/admin/ingestion",
      "/admin/ingestion/jobs/:jobId",
      "/admin/ingestion/sources/:sourceId/run",
    ],
    at,
  );

it("일반 회원에게는 수집 관리 자료를 요청하지 않는다", () => {
  vi.mocked(sessionSnapshot).mockReturnValue(member);
  show();
  expect(screen.getByRole("alert")).toHaveTextContent("관리자만");
  expect(readAdmin).not.toHaveBeenCalled();
});

it("수집기나 이용 허가가 없는 소스, 국내산을 가려낼 수 없는 소스에는 실행 요청을 주지 않는다", async () => {
  serve({
    sources: [
      source({ id: "ready", name: "준비된 소스", intervalSeconds: 604800 }),
      source({
        id: "no-adapter",
        name: "수집기 없는 소스",
        adapterAvailable: false,
      }),
      source({
        id: "no-permission",
        name: "허가 없는 소스",
        collectionAllowed: false,
        adapterAvailable: false,
      }),
      source({
        id: "originless",
        name: "일반 음식점 소스",
        domesticQualificationSupported: false,
      }),
    ],
    jobs: [job()],
  });
  show();
  const ready = (await screen.findByText("준비된 소스")).closest(
    ".admin-card, tr",
  ) as HTMLElement;
  expect(
    within(ready).getByRole("link", { name: "수집 실행 요청" }),
  ).toHaveAttribute("href", "/admin/ingestion/sources/ready/run");
  expect(within(ready).getByText("7일")).toBeInTheDocument();
  expect(within(ready).getByText("확인됨")).toHaveClass("status-badge");
  expect(screen.getAllByRole("link", { name: "수집 실행 요청" })).toHaveLength(
    1,
  );
  expect(
    screen.getByText("수집기가 없어서 실행할 수 없어요."),
  ).toBeInTheDocument();
  const blocked = screen
    .getByText("허가 없는 소스")
    .closest(".admin-card, tr") as HTMLElement;
  expect(
    within(blocked).getByText("이용 허가와 수집기가 없어서 실행할 수 없어요."),
  ).toBeInTheDocument();
  expect(within(blocked).getByText("허가 확인 필요")).toBeInTheDocument();
  expect(within(blocked).getByText("미확인")).toBeInTheDocument();
  expect(
    screen.getByText(
      "국내산을 쓰는지 가려낼 수 없는 소스예요. 새로 수집하거나 다시 시작할 수 없어요.",
    ),
  ).toBeInTheDocument();
  const row = await screen.findByRole("link", {
    name: /준비된 소스|테스트 소스|이름을 확인하지 못한 소스/,
  });
  expect(row).toHaveAttribute("href", "/admin/ingestion/jobs/test-job");
  expect(screen.getByText("일부 처리, 재개 필요")).toHaveClass("status-badge");
  expect(
    screen.getByText(
      /조회 범위 처리 완료는 조회한 범위의 페이지를 다 받았다는 뜻이에요/,
    ),
  ).toBeInTheDocument();
});

it("넓은 화면의 작업 표는 끝난 작업에만 끝난 때를 적고 나머지는 지어내지 않는다", async () => {
  expect(jobEnd(job({ status: "RUNNING" }))).toBeUndefined();
  expect(jobEnd(job({ status: "WAITING" }))).toBeUndefined();
  expect(jobEnd(job({ status: "SUCCEEDED" }))).toBe("2026-12-14T18:09:00Z");
  serve({
    sources: [source()],
    jobs: [
      job({ id: "queued", status: "QUEUED" }),
      job({ id: "running", status: "RUNNING" }),
      job({ id: "failed", status: "FAILED" }),
    ],
  });
  wideScreen();
  show();
  const rows = (
    await screen.findAllByRole("link", { name: "테스트 소스" })
  ).map((link) => link.closest("tr")!);
  expect(rows[0]).toHaveTextContent("아직 시작 전");
  expect(rows[1]).toHaveTextContent("진행 중");
  expect(rows[2]).toHaveTextContent("12. 15. 오전 3:09");
  expect(rows[2]).toHaveTextContent("실패");
  expect(screen.getByText("고른 작업이 없어요.")).toBeInTheDocument();
  expect(screen.getByText(/15초마다 상태를 새로 확인해요/)).toBeInTheDocument();
});

it("자료가 없거나 불러오지 못하면 빈 표 대신 그렇다고 알린다", async () => {
  serve({});
  const first = show();
  expect(
    await screen.findByText("등록된 수집 소스가 없어요."),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("아직 수집 작업이 없어요."),
  ).toBeInTheDocument();
  first.unmount();
  vi.mocked(readAdmin).mockRejectedValue(new ApiError(503));
  show();
  expect(
    await screen.findByText("수집 소스를 불러오지 못했어요."),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("수집 작업을 불러오지 못했어요."),
  ).toBeInTheDocument();
  expect(screen.getByText("15초 뒤에 다시 확인해요.")).toBeInTheDocument();
});

it("고른 작업은 처리 이력과 격리된 레코드를 원문 없이 코드와 위치만 보여 준다", async () => {
  serve({
    sources: [source()],
    jobs: [job()],
    events: {
      items: [
        { id: 1, pageNo: 1, status: "SUCCEEDED" },
        { id: 2, pageNo: 2, status: "WAITING", errorCode: "TIMEOUT" },
        { id: 3, pageNo: 3, status: "FAILED", errorCode: "SOURCE_DOWN" },
      ],
      nextCursor: 3,
    },
    quarantines: {
      items: [
        { id: "q1", pageNo: 2, rowIndex: 37, errorCode: "ADDRESS_MISSING" },
      ],
    },
  });
  show("/admin/ingestion/jobs/test-job");
  expect(
    await screen.findByRole("heading", { name: "고른 작업" }),
  ).toBeInTheDocument();
  expect(await screen.findByText("100건")).toBeInTheDocument();
  expect(screen.getByText("3페이지", { selector: "dd" })).toBeInTheDocument();
  expect(screen.getByText("2026. 12. 15. 오전 3:09")).toBeInTheDocument();
  expect(await screen.findByText("TIMEOUT")).toBeInTheDocument();
  expect(screen.getByText("처리 완료")).toHaveClass("status-badge");
  expect(screen.getByText("재시도 대기")).toHaveClass("status-badge");
  expect(
    within(screen.getByText("SOURCE_DOWN").closest("tr")!).getByText("실패"),
  ).toBeInTheDocument();
  expect(await screen.findByText("ADDRESS_MISSING")).toBeInTheDocument();
  expect(screen.getByText("37행")).toBeInTheDocument();
  expect(
    screen.getByText(/원문의 개인정보와 비밀값은 나오지 않아요/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "수집 관리로 돌아가기" }),
  ).toHaveAttribute("href", "/admin/ingestion");
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "처리 이력 더 보기" }));
  expect(readAdmin).toHaveBeenCalledWith(
    "jobs/test-job/events?cursor=3&limit=50",
    expect.any(AbortSignal),
  );
});

it("실행 요청은 페이지 수와 이유를 확인하고 팝업을 거쳐 보내며 같은 내용은 같은 요청 키로 다시 보낸다", async () => {
  serve({ sources: [source()], jobs: [] });
  vi.mocked(requestRun).mockRejectedValueOnce(new ApiError(503));
  vi.mocked(requestRun).mockResolvedValue(
    job({ id: "new-job", status: "QUEUED" }),
  );
  show("/admin/ingestion/sources/test-source/run");
  const actor = userEvent.setup();
  const pages = await screen.findByLabelText("더 받을 페이지 수");
  expect(screen.getByLabelText("증분 수집")).toBeChecked();
  await actor.clear(pages);
  await actor.type(pages, "101");
  await actor.click(screen.getByRole("button", { name: "수집 실행 요청" }));
  expect(pages).toHaveAccessibleDescription(
    expect.stringContaining("1부터 100까지 적어 주세요."),
  );
  expect(
    screen.getByText("다시 실행하는 이유를 적어 주세요."),
  ).toBeInTheDocument();
  expect(requestRun).not.toHaveBeenCalled();
  await actor.clear(pages);
  await actor.type(pages, "2");
  await actor.type(
    screen.getByLabelText("다시 실행하는 이유"),
    "테스트 수집 재개",
  );
  await actor.click(screen.getByRole("button", { name: "수집 실행 요청" }));
  const dialog = screen.getByRole("dialog", { name: "수집을 실행할까요?" });
  expect(dialog).toHaveTextContent(
    "테스트 소스에서 증분 수집으로 2페이지를 더 받아요.",
  );
  expect(requestRun).not.toHaveBeenCalled();
  await actor.click(
    within(dialog).getByRole("button", { name: "실행 요청하기" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "수집기를 지금 쓸 수 없어요.",
  );
  expect(screen.getByLabelText("다시 실행하는 이유")).toHaveValue(
    "테스트 수집 재개",
  );
  await actor.click(screen.getByRole("button", { name: "수집 실행 요청" }));
  await actor.click(screen.getByRole("button", { name: "실행 요청하기" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "수집 실행을 요청했어요. 지금 상태는 실행 대기예요.",
  );
  expect(requestRun).toHaveBeenCalledTimes(2);
  expect(requestRun).toHaveBeenLastCalledWith(
    "test-source",
    { mode: "INCREMENTAL", pageBudget: 2, reason: "테스트 수집 재개" },
    expect.any(String),
  );
  const keys = vi.mocked(requestRun).mock.calls.map((call) => call[2]);
  expect(keys[0]).toBe(keys[1]);
  expect(
    await screen.findByRole("heading", { name: "고른 작업" }),
  ).toBeInTheDocument();
  expect(readAdmin).toHaveBeenCalledWith(
    "jobs/new-job",
    expect.any(AbortSignal),
  );
});

it("실행할 수 없는 소스의 요청 주소로 들어와도 양식을 열지 않는다", async () => {
  serve({
    sources: [source({ domesticQualificationSupported: false })],
    jobs: [],
  });
  show("/admin/ingestion/sources/test-source/run");
  expect(
    await screen.findByText("이 소스는 수집을 실행할 수 없어요."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "수집 실행 요청" }),
  ).not.toBeInTheDocument();
  expect(requestRun).not.toHaveBeenCalled();
});
