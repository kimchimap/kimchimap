import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPlace } from "../report/place";
import { findRegisteredPlaces } from "./api";
import { RegionSearch } from "./RegionSearch";
import { findRegions, type Region } from "./sdk";
vi.mock("./sdk", () => ({ findRegions: vi.fn() }));
vi.mock("./api", () => ({ findRegisteredPlaces: vi.fn() }));
const onSelect = vi.fn(),
  onOpen = vi.fn();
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
    <MemoryRouter>
      <RegionSearch onSelect={onSelect} onOpen={onOpen} />
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("지역·가게 찾기"), keyword);
  await user.click(screen.getByRole("button", { name: "찾기" }));
  return user;
}

it("검색한 가게가 지도에 있으면 원산지를 열고, 없으면 이름과 주소를 담아 제보로 보낸다", async () => {
  vi.mocked(findRegions).mockResolvedValue([known, fresh, station]);
  vi.mocked(findRegisteredPlaces).mockResolvedValue({ "101": "restaurant-1" });
  const user = await search();
  const report = await screen.findByRole("link", {
    name: "이 가게 제보하기, 가상 테스트 & 보쌈",
  });
  // 음식점이 아닌 장소는 등록 여부를 묻지도, 제보로 보내지도 않는다.
  expect(findRegisteredPlaces).toHaveBeenCalledWith([known, fresh]);
  expect(screen.getAllByRole("link")).toHaveLength(1);
  const href = report.getAttribute("href")!;
  expect(href.startsWith("/reports/new?")).toBe(true);
  expect(readPlace(new URLSearchParams(href.split("?")[1]))).toEqual({
    placeId: "202",
    name: "가상 테스트 & 보쌈",
    address: "서울 테스트구 테스트로 2",
    latitude: 37.51,
    longitude: 127.01,
    phone: "02-123-4567",
  });
  await user.click(
    screen.getByRole("button", { name: "원산지 보기, 가상 테스트 김치찌개" }),
  );
  expect(onOpen).toHaveBeenCalledWith("restaurant-1", known.center);
  expect(screen.queryByText(/카카오 장소 검색 결과/)).not.toBeInTheDocument();
});

it("장소를 고르면 지도를 그곳으로 옮긴다", async () => {
  vi.mocked(findRegions).mockResolvedValue([station]);
  const user = await search();
  await user.click(
    await screen.findByRole("button", { name: /가상 테스트역/ }),
  );
  expect(onSelect).toHaveBeenCalledWith(station.center);
  expect(findRegisteredPlaces).not.toHaveBeenCalled();
});

it("지도에 있는 가게인지 확인하지 못해도 제보는 받는다", async () => {
  vi.mocked(findRegions).mockResolvedValue([known]);
  vi.mocked(findRegisteredPlaces).mockRejectedValue(new Error("network"));
  await search();
  expect(
    await screen.findByRole("link", {
      name: "이 가게 제보하기, 가상 테스트 김치찌개",
    }),
  ).toBeInTheDocument();
});

it("찾지 못하면 지도에서 위치를 눌러 제보할 수 있다고 알린다", async () => {
  vi.mocked(findRegions).mockResolvedValue([]);
  await search();
  expect(await screen.findByRole("status")).toHaveTextContent(
    "찾지 못했어요. 다른 이름으로 검색하거나 지도에서 위치를 눌러 제보해 보세요.",
  );
});
