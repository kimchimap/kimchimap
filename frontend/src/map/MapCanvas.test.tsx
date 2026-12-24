import { StrictMode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MapCanvas } from "./MapCanvas";
import { kimchiIngredients } from "../origin/kimchi";
import { loadMapSdk, type KakaoMaps } from "./sdk";
vi.mock("./sdk", async (original) => ({
  ...(await original<typeof import("./sdk")>()),
  loadMapSdk: vi.fn(),
}));
afterEach(() => vi.unstubAllGlobals());
it("개발 모드와 결과 변경에서 생성한 마커·이벤트·크기 관찰을 정리하고, 지도를 눌러 위치를 고르는 길은 두지 않는다", async () => {
  const disconnect = vi.fn(),
    add = vi.fn(),
    remove = vi.fn(),
    detach = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect = disconnect;
    },
  );
  const point = { getLat: () => 37.56, getLng: () => 126.97 };
  const map = {
    getBounds: () => ({ getSouthWest: () => point, getNorthEast: () => point }),
    getCenter: () => point,
    setCenter: vi.fn(),
    relayout: vi.fn(),
  };
  const sdk = {
    Map: class {
      constructor() {
        return map;
      }
    },
    LatLng: class {},
    Size: class {},
    Point: class {},
    MarkerImage: class {},
    Marker: class {
      setMap = detach;
      setZIndex() {}
      setOpacity() {}
    },
    event: { addListener: add, removeListener: remove },
  } as unknown as KakaoMaps;
  vi.mocked(loadMapSdk).mockResolvedValue(sdk);
  const selected = vi.fn(),
    bounds = vi.fn();
  const view = (
    items: { id: string; latitude: number; longitude: number }[],
  ) => (
    <StrictMode>
      <MapCanvas
        center={{ latitude: 37.56, longitude: 126.97 }}
        items={items}
        selected=""
        onBounds={bounds}
        onSelect={selected}
      />
    </StrictMode>
  );
  const { rerender, unmount } = render(
    view([{ id: "first", latitude: 37.56, longitude: 126.97 }]),
  );
  await waitFor(() =>
    expect(
      add.mock.calls.some((call) => call[0] === map && call[1] === "dragend"),
    ).toBe(true),
  );
  expect(
    add.mock.calls.some((call) => call[0] === map && call[1] === "click"),
  ).toBe(false);
  expect(
    screen.queryByRole("button", { name: "지도 중심 위치 선택" }),
  ).not.toBeInTheDocument();
  rerender(view([{ id: "second", latitude: 37.57, longitude: 126.98 }]));
  expect(detach).toHaveBeenCalledWith(null);
  unmount();
  expect(remove.mock.calls).toHaveLength(add.mock.calls.length);
  expect(disconnect).toHaveBeenCalledTimes(1);
  expect(detach).toHaveBeenCalledTimes(2);
});
it("핀마다 재료 종류의 이미지와 이름을 붙이고 범례를 보여 준다", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const point = { getLat: () => 37.56, getLng: () => 126.97 };
  const markers: { title: string; image: { source: string } }[] = [];
  const sdk = {
    Map: class {
      getBounds = () => ({
        getSouthWest: () => point,
        getNorthEast: () => point,
      });
      getCenter = () => point;
      setCenter() {}
      relayout() {}
    },
    LatLng: class {},
    Size: class {},
    Point: class {},
    MarkerImage: class {
      constructor(public source: string) {}
    },
    Marker: class {
      constructor(options: { title: string; image: { source: string } }) {
        markers.push(options);
      }
      setMap() {}
      setZIndex() {}
      setOpacity() {}
    },
    event: { addListener() {}, removeListener() {} },
  } as unknown as KakaoMaps;
  vi.mocked(loadMapSdk).mockResolvedValue(sdk);
  const { cabbage, pepper } = kimchiIngredients;
  const shop = (id: string, markerIngredientIds?: string[]) => ({
    id,
    name: `가상 ${id} 김치찌개집`,
    latitude: 37.56,
    longitude: 126.97,
    ...(markerIngredientIds ? { markerIngredientIds } : {}),
  });
  const items = [
    shop("배추", [cabbage]),
    shop("고춧가루", [pepper]),
    shop("둘 다", [cabbage, pepper]),
    shop("미확인", []),
    shop("이전 응답"),
  ];
  const view = (picked?: {
    latitude: number;
    longitude: number;
    name: string;
  }) => (
    <MapCanvas
      center={{ latitude: 37.56, longitude: 126.97 }}
      items={items}
      selected=""
      onBounds={() => {}}
      onSelect={() => {}}
      picked={picked}
    />
  );
  const { rerender } = render(view());
  const legend = await screen.findByRole("list", { name: "지도 핀 안내" });
  expect(
    within(legend)
      .getAllByRole("listitem")
      .map((item) => item.textContent),
  ).toEqual(["배추 국산", "고춧가루 국산", "둘 다 국산"]);
  await waitFor(() => expect(markers).toHaveLength(5));
  expect(markers.map((marker) => marker.title)).toEqual([
    "가상 배추 김치찌개집, 배추 국내산",
    "가상 고춧가루 김치찌개집, 고춧가루 국내산",
    "가상 둘 다 김치찌개집, 배추와 고춧가루 국내산",
    "가상 미확인 김치찌개집, 국내산으로 확인된 재료 없음",
    "가상 이전 응답 김치찌개집, 국내산으로 확인된 재료 없음",
  ]);
  const images = markers.map((marker) => marker.image);
  expect(new Set(images.slice(0, 4)).size).toBe(4);
  expect(images[4]).toBe(images[3]);
  // 검색 결과에서 고른 가게의 자리에만 제보용 핀을 하나 더 세운다.
  rerender(
    view({ latitude: 37.57, longitude: 126.98, name: "가상 검색 가게" }),
  );
  await waitFor(() => expect(markers).toHaveLength(6));
  expect(markers[5]!.title).toBe("검색한 가게 가상 검색 가게");
  expect(images).not.toContain(markers[5]!.image);
});
it("지도를 불러오지 못하면 핀 범례를 보여 주지 않는다", async () => {
  vi.mocked(loadMapSdk).mockRejectedValue(new Error("MAP_KEY_MISSING"));
  render(
    <MapCanvas
      center={{ latitude: 37.56, longitude: 126.97 }}
      items={[]}
      selected=""
      onBounds={() => {}}
      onSelect={() => {}}
    />,
  );
  expect(
    await screen.findByText("지도를 아직 연결하지 않았어요"),
  ).toBeVisible();
  expect(screen.queryByRole("list", { name: "지도 핀 안내" })).toBeNull();
});
it("현재 위치 보기 단추로 위치를 묻고, 받은 자리에 가게 핀과 다른 파란 점을 하나 찍는다", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const markers: { title: string; image: { source: string } }[] = [];
  const point = { getLat: () => 37.56, getLng: () => 126.97 };
  const sdk = {
    Map: class {
      getBounds = () => ({
        getSouthWest: () => point,
        getNorthEast: () => point,
      });
      getCenter = () => point;
      setCenter() {}
      relayout() {}
    },
    LatLng: class {},
    Size: class {},
    Point: class {},
    MarkerImage: class {
      constructor(public source: string) {}
    },
    Marker: class {
      constructor(options: { title: string; image: { source: string } }) {
        markers.push(options);
      }
      setMap() {}
      setZIndex() {}
      setOpacity() {}
    },
    event: { addListener() {}, removeListener() {} },
  } as unknown as KakaoMaps;
  vi.mocked(loadMapSdk).mockResolvedValue(sdk);
  const locate = vi.fn();
  const view = (
    location?: { latitude: number; longitude: number },
    locating = false,
  ) => (
    <MapCanvas
      center={{ latitude: 37.56, longitude: 126.97 }}
      items={[]}
      selected=""
      onBounds={() => {}}
      onSelect={() => {}}
      location={location}
      locating={locating}
      onLocate={locate}
    />
  );
  const { rerender } = render(view());
  const button = await screen.findByRole("button", { name: "현재 위치 보기" });
  expect(markers).toHaveLength(0);
  button.click();
  expect(locate).toHaveBeenCalledTimes(1);
  // 확인하는 동안에는 다시 눌러도 또 묻지 않는다.
  rerender(view(undefined, true));
  expect(button).toHaveAttribute("aria-busy", "true");
  button.click();
  expect(locate).toHaveBeenCalledTimes(1);
  rerender(view({ latitude: 37.5, longitude: 127.03 }));
  await waitFor(() => expect(markers).toHaveLength(1));
  expect(markers[0]!.title).toBe("현재 위치");
  expect(decodeURIComponent(markers[0]!.image.source)).toContain("#2f6fed");
  expect(button).not.toHaveAttribute("aria-busy");
});
