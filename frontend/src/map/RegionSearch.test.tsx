import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findRegisteredPlaces } from "./api";
import { RegionSearch } from "./RegionSearch";
import { findRegions, type Region } from "./sdk";
vi.mock("./sdk", () => ({ findRegions: vi.fn() }));
vi.mock("./api", () => ({ findRegisteredPlaces: vi.fn() }));
const onSelect = vi.fn(),
  onOpen = vi.fn(),
  onPlace = vi.fn();
const known: Region = {
  id: "101",
  name: "가상 테스트 김치찌개",
  address: "서울 테스트구 테스트로 1",
  center: { latitude: 37.5, longitude: 127 },
  restaurant: true,
};
const fresh: Region = {
  id: "202",
  name: "가상 테스트 & 보쌈",
  address: "서울 테스트구 테스트로 2",
  center: { latitude: 37.51, longitude: 127.01 },
  restaurant: true,
  phone: "02-123-4567",
};
const station: Region = {
  id: "303",
  name: "가상 테스트역",
  address: "서울 테스트구 테스트로 3",
  center: { latitude: 37.52, longitude: 127.02 },
  restaurant: false,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("VITE_KAKAO_JAVASCRIPT_KEY", "test-javascript-key");
});
afterEach(() => vi.unstubAllEnvs());
async function search(keyword = "테스트") {
  render(
    <RegionSearch onSelect={onSelect} onOpen={onOpen} onPlace={onPlace} />,
  );
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("지역·가게 찾기"), keyword);
  await user.click(screen.getByRole("button", { name: "찾기" }));
  return user;
}

it("지도에 없는 가게를 고르면 이름과 주소를 담아 그 가게를 지도에 표시하게 한다", async () => {
  vi.mocked(findRegions).mockResolvedValue([known, fresh, station]);
  vi.mocked(findRegisteredPlaces).mockResolvedValue({ "101": "restaurant-1" });
  const user = await search();
  // 이미 지도에 있는 가게에만 표시가 붙고, 줄 안에는 제보로 가는 길이 없다.
  expect(await screen.findAllByText("원산지 보기")).toHaveLength(1);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  // 음식점이 아닌 장소는 등록 여부를 묻지 않는다.
  expect(findRegisteredPlaces).toHaveBeenCalledWith([known, fresh]);
  await user.click(screen.getByRole("button", { name: /가상 테스트 & 보쌈/ }));
  expect(onPlace).toHaveBeenCalledWith({
    placeId: "202",
    name: "가상 테스트 & 보쌈",
    address: "서울 테스트구 테스트로 2",
    latitude: 37.51,
    longitude: 127.01,
    phone: "02-123-4567",
  });
  expect(onOpen).not.toHaveBeenCalled();
  expect(screen.queryByText(/카카오 장소 검색 결과/)).not.toBeInTheDocument();
});

it("이미 지도에 있는 가게를 고르면 제보 대신 그 가게의 원산지를 연다", async () => {
  vi.mocked(findRegions).mockResolvedValue([known, fresh]);
  vi.mocked(findRegisteredPlaces).mockResolvedValue({ "101": "restaurant-1" });
  const user = await search();
  await screen.findByText("원산지 보기");
  await user.click(
    screen.getByRole("button", { name: /가상 테스트 김치찌개/ }),
  );
  expect(onOpen).toHaveBeenCalledWith("restaurant-1", known.center);
  expect(onPlace).not.toHaveBeenCalled();
  expect(screen.queryByText(/카카오 장소 검색 결과/)).not.toBeInTheDocument();
});

it("확인이 끝나기 전에 골라도 이미 있는 가게에는 제보를 권하지 않는다", async () => {
  let finish: (known: Record<string, string>) => void = () => {};
  vi.mocked(findRegions).mockResolvedValue([known]);
  vi.mocked(findRegisteredPlaces).mockReturnValue(
    new Promise((resolve) => (finish = resolve)),
  );
  const user = await search();
  await user.click(
    await screen.findByRole("button", { name: /가상 테스트 김치찌개/ }),
  );
  expect(onOpen).not.toHaveBeenCalled();
  expect(onPlace).not.toHaveBeenCalled();
  finish({ "101": "restaurant-1" });
  await waitFor(() =>
    expect(onOpen).toHaveBeenCalledWith("restaurant-1", known.center),
  );
  expect(onPlace).not.toHaveBeenCalled();
});

it("장소를 고르면 지도를 그곳으로 옮긴다", async () => {
  vi.mocked(findRegions).mockResolvedValue([station]);
  const user = await search();
  await user.click(
    await screen.findByRole("button", { name: /가상 테스트역/ }),
  );
  expect(onSelect).toHaveBeenCalledWith(station.center);
  expect(onPlace).not.toHaveBeenCalled();
  expect(findRegisteredPlaces).not.toHaveBeenCalled();
});

it("지도에 있는 가게인지 확인하지 못해도 제보는 받는다", async () => {
  vi.mocked(findRegions).mockResolvedValue([known]);
  vi.mocked(findRegisteredPlaces).mockRejectedValue(new Error("network"));
  const user = await search();
  await user.click(
    await screen.findByRole("button", { name: /가상 테스트 김치찌개/ }),
  );
  await waitFor(() =>
    expect(onPlace).toHaveBeenCalledWith({
      placeId: "101",
      name: "가상 테스트 김치찌개",
      address: "서울 테스트구 테스트로 1",
      latitude: 37.5,
      longitude: 127,
    }),
  );
});

it("찾지 못하면 다르게 검색해 보라고 알리고 지도를 눌러 제보하라고 하지 않는다", async () => {
  vi.mocked(findRegions).mockResolvedValue([]);
  await search();
  expect(await screen.findByRole("status")).toHaveTextContent(
    "찾지 못했어요. 가게 이름을 조금 다르게 적거나 지역 이름을 붙여 다시 검색해 보세요.",
  );
});
