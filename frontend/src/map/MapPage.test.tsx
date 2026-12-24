import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MapPage } from "./MapPage";
import { readPlace } from "../report/place";
import { searchRestaurants } from "./api";
vi.mock("./api", () => ({ searchRestaurants: vi.fn() }));
vi.mock("./MapCanvas", () => ({
  MapCanvas: ({
    picked,
    location,
    onLocate,
  }: {
    picked?: { name: string };
    location?: { latitude: number; longitude: number };
    onLocate: () => void;
  }) => (
    <>
      <p>테스트 지도 핀 {picked ? picked.name : "없음"}</p>
      <p>
        테스트 현재 위치{" "}
        {location ? `${location.latitude},${location.longitude}` : "없음"}
      </p>
      <button onClick={onLocate}>현재 위치 보기</button>
    </>
  ),
}));
const searched = {
  placeId: "202",
  name: "가상 테스트 보쌈",
  address: "서울 테스트구 테스트로 2",
  latitude: 37.51,
  longitude: 127.01,
};
// 실제 검색 상자는 그대로 두고, 카카오 검색 결과에서 가게를 고른 순간만 대신한다.
vi.mock("./RegionSearch", async (original) => {
  const { RegionSearch } = await original<typeof import("./RegionSearch")>();
  return {
    RegionSearch: (props: Parameters<typeof RegionSearch>[0]) => (
      <>
        <RegionSearch {...props} />
        <button onClick={() => props.onPlace(searched)}>
          테스트 검색 결과 고르기
        </button>
      </>
    ),
  };
});
vi.mock("../restaurant/RestaurantDetail", () => ({
  RestaurantDetail: ({ id }: { id: string }) => <h1>테스트 상세 {id}</h1>,
}));
beforeEach(() => {
  localStorage.setItem("km-tutorial-seen", "1");
  vi.mocked(searchRestaurants).mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.endsWith("ingredients")
              ? [
                  { id: "cabbage", name: "배추" },
                  { id: "pepper", name: "고춧가루" },
                ]
              : url.endsWith("countries")
                ? [{ code: "KR", name: "대한민국" }]
                : { status: "UP" },
          ),
        ),
      ),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());
function show() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <MapPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it("상세를 닫아도 필터·목록·검색 요청을 유지하고 초점을 돌려준다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({
    items: [
      { id: "test-id", name: "가상 테스트 지도 업소", distanceMeters: 100 },
    ],
  });
  show();
  const user = userEvent.setup();
  const item = await screen.findByRole("button", {
    name: /가상 테스트 지도 업소/,
  });
  await user.click(item);
  expect(
    await screen.findByRole("heading", { name: "테스트 상세 test-id" }),
  ).toBeVisible();
  await user.click(screen.getByRole("button", { name: "목록으로 돌아가기" }));
  expect(
    screen.getByRole("button", { name: /가상 테스트 지도 업소/ }),
  ).toBeVisible();
  expect(
    screen.getByRole("button", { name: /가상 테스트 지도 업소/ }),
  ).toHaveFocus();
  expect(searchRestaurants).toHaveBeenCalledTimes(1);
});
it("지도 장애와 독립적인 지역 선택은 취소 가능한 실제 검색 계약을 사용한다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  await screen.findByText("조건에 맞는 가게가 없어요");
  fireEvent.change(screen.getByLabelText("기본 지역 선택"), {
    target: { value: "부산" },
  });
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: { latitude: 35.1796, longitude: 129.0756 },
        radiusMeters: 3000,
      }),
      expect.any(AbortSignal),
    ),
  );
});
it("위치를 자동 요청하지 않고 권한 거부 후 지역 검색을 유지한다", async () => {
  const locate = vi.fn((_success, error) => error({ code: 1 }));
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: locate },
  });
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  expect(locate).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "내 주변 찾기" }),
  ).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "현재 위치 보기" }));
  expect(await screen.findByText(/위치 권한이 꺼져 있어요/)).toBeVisible();
  expect(screen.getByText("테스트 현재 위치 없음")).toBeInTheDocument();
  expect(screen.getByLabelText("기본 지역 선택")).toBeEnabled();
});
it("현재 위치 보기를 누르면 지도를 내 위치로 옮기고 그 자리를 지도에 넘긴다", async () => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (success: PositionCallback) =>
        success({
          coords: { latitude: 37.4979, longitude: 127.0276 },
        } as GeolocationPosition),
    },
  });
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  await userEvent.click(screen.getByRole("button", { name: "현재 위치 보기" }));
  expect(
    await screen.findByText("테스트 현재 위치 37.4979,127.0276"),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: { latitude: 37.4979, longitude: 127.0276 },
        radiusMeters: 3000,
      }),
      expect.any(AbortSignal),
    ),
  );
  // 검색 범위는 그대로 현재 지도 영역이다.
  expect(screen.getByLabelText("검색 범위")).toHaveValue("bounds");
});

it("지역 변경 때 이전 검색을 취소하고 늦은 결과를 새 목록에 섞지 않는다", async () => {
  let finish: (
    result: Awaited<ReturnType<typeof searchRestaurants>>,
  ) => void = () => {};
  let previousSignal: AbortSignal | undefined;
  vi.mocked(searchRestaurants)
    .mockImplementationOnce((_request, signal) => {
      previousSignal = signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    })
    .mockResolvedValue({ items: [{ id: "new", name: "가상 테스트 새 지역" }] });
  show();
  await waitFor(() => expect(searchRestaurants).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText("기본 지역 선택"), {
    target: { value: "부산" },
  });
  expect(
    await screen.findByRole("button", { name: /가상 테스트 새 지역/ }),
  ).toBeVisible();
  expect(previousSignal?.aborted).toBe(true);
  await act(async () =>
    finish({ items: [{ id: "old", name: "가상 테스트 이전 지역" }] }),
  );
  expect(screen.queryByText("가상 테스트 이전 지역")).not.toBeInTheDocument();
});

it("세 김치 필터는 같은 품목의 국내산 조건으로만 요청한다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  await waitFor(() => expect(searchRestaurants).toHaveBeenCalled());
  const user = userEvent.setup();
  for (const [label, ids] of [
    ["국산 배추", ["00000000-0000-4000-8000-000000000001"]],
    ["국산 고춧가루", ["00000000-0000-4000-8000-000000000002"]],
    [
      "둘 다 국산",
      [
        "00000000-0000-4000-8000-000000000001",
        "00000000-0000-4000-8000-000000000002",
      ],
    ],
  ] as const) {
    await user.click(screen.getByRole("button", { name: label }));
    await waitFor(() =>
      expect(searchRestaurants).toHaveBeenLastCalledWith(
        expect.objectContaining({
          groups: [
            {
              ingredients: ids.map((ingredientId) => ({
                ingredientId,
                mode: "DOMESTIC",
                countries: [],
                includeMixed: false,
              })),
            },
          ],
        }),
        expect.any(AbortSignal),
      ),
    );
    expect(screen.getByRole("button", { name: label })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});
it("검색 결과에서 고른 가게만 지도에 핀으로 세우고 그 가게를 제보 경로로 전달한다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  expect(screen.getByText("테스트 지도 핀 없음")).toBeInTheDocument();
  expect(
    screen.queryByRole("region", { name: "검색한 가게" }),
  ).not.toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "테스트 검색 결과 고르기" }),
  );
  expect(
    screen.getByText("테스트 지도 핀 가상 테스트 보쌈"),
  ).toBeInTheDocument();
  const panel = within(screen.getByRole("region", { name: "검색한 가게" }));
  expect(
    panel.getByRole("heading", { name: "가상 테스트 보쌈" }),
  ).toBeInTheDocument();
  expect(panel.getByText("서울 테스트구 테스트로 2")).toBeInTheDocument();
  const href = panel
    .getByRole("link", { name: "이 가게 제보하기" })
    .getAttribute("href")!;
  expect(readPlace(new URLSearchParams(href.split("?")[1]))).toEqual(searched);
  await userEvent.click(panel.getByRole("button", { name: "선택 취소" }));
  expect(
    screen.queryByRole("link", { name: "이 가게 제보하기" }),
  ).not.toBeInTheDocument();
  expect(screen.getByText("테스트 지도 핀 없음")).toBeInTheDocument();
});

it("재료를 바꿔도 근거와 관찰일을 유지하며 각각 해제할 수 있다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  const user = userEvent.setup();
  await user.selectOptions(screen.getByLabelText("관찰일"), "30");
  await user.selectOptions(
    screen.getByLabelText("근거 종류"),
    "SIGNBOARD_OBSERVATION",
  );
  await user.click(screen.getByRole("button", { name: "국산 고춧가루" }));
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({
        groups: [
          {
            ingredients: [
              expect.objectContaining({
                ingredientId: "00000000-0000-4000-8000-000000000002",
              }),
            ],
          },
        ],
        maxAgeDays: 30,
        evidenceKinds: ["SIGNBOARD_OBSERVATION"],
      }),
      expect.any(AbortSignal),
    ),
  );
  await user.selectOptions(screen.getByLabelText("관찰일"), "");
  await user.selectOptions(screen.getByLabelText("근거 종류"), "");
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({ evidenceKinds: [] }),
      expect.any(AbortSignal),
    ),
  );
  expect(vi.mocked(searchRestaurants).mock.lastCall?.[0]).not.toHaveProperty(
    "maxAgeDays",
  );
});

it("지도 영역을 얻기 전에는 기본 반경을 사용하고 반경 모드 선택은 보존한다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  show();
  const user = userEvent.setup();
  const mode = screen.getByLabelText("검색 범위");
  await user.selectOptions(mode, "radius");
  await user.selectOptions(screen.getByLabelText("반경"), "50000");
  await user.selectOptions(mode, "bounds");
  await user.selectOptions(screen.getByLabelText("기본 지역 선택"), "부산");
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({
        radiusMeters: 3000,
        center: { latitude: 35.1796, longitude: 129.0756 },
      }),
      expect.any(AbortSignal),
    ),
  );
  await user.selectOptions(mode, "radius");
  expect(screen.getByLabelText("반경")).toHaveValue("50000");
  await waitFor(() =>
    expect(searchRestaurants).toHaveBeenLastCalledWith(
      expect.objectContaining({ radiusMeters: 50000 }),
      expect.any(AbortSignal),
    ),
  );
});

it("다른 지역으로 이동하면 이전 업소 상세와 검색한 가게 선택을 해제한다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({
    items: [{ id: "test-old", name: "가상 테스트 가게" }],
  });
  show();
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole("button", { name: /가상 테스트 가게/ }),
  );
  await user.selectOptions(screen.getByLabelText("기본 지역 선택"), "부산");
  expect(
    screen.queryByRole("heading", { name: /테스트 상세/ }),
  ).not.toBeInTheDocument();
  await user.click(
    screen.getByRole("button", { name: "테스트 검색 결과 고르기" }),
  );
  expect(
    screen.getByRole("link", { name: "이 가게 제보하기" }),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("기본 지역 선택"), "제주");
  expect(
    screen.queryByRole("link", { name: "이 가게 제보하기" }),
  ).not.toBeInTheDocument();
});

it("처음 지도를 열면 튜토리얼이 뜨고, 닫은 뒤에는 다시 뜨지 않는다", async () => {
  localStorage.removeItem("km-tutorial-seen");
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  const user = userEvent.setup();
  const first = show();
  expect(
    screen.getByRole("dialog", { name: "핀으로 국산 재료를 구분해요" }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "건너뛰기" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(localStorage.getItem("km-tutorial-seen")).toBe("1");
  first.unmount();
  show();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("이미 본 사람도 목록 아래에서 이용 방법을 다시 볼 수 있다", async () => {
  vi.mocked(searchRestaurants).mockResolvedValue({ items: [] });
  const user = userEvent.setup();
  show();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "이용 방법 다시 보기" }));
  expect(
    screen.getByRole("dialog", { name: "핀으로 국산 재료를 구분해요" }),
  ).toBeInTheDocument();
});
