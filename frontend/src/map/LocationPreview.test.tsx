import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LocationPreview } from "./LocationPreview";
import { loadMapSdk, type KakaoMaps } from "./sdk";

vi.mock("./sdk", async (original) => ({
  ...(await original<typeof import("./sdk")>()),
  loadMapSdk: vi.fn(),
}));

it("제보한 좌표에 핀 하나를 놓고 화면을 떠나면 치운다", async () => {
  const points: number[][] = [];
  const marked = vi.fn();
  const setMap = vi.fn();
  vi.mocked(loadMapSdk).mockResolvedValue({
    Map: class {},
    LatLng: class {
      constructor(latitude: number, longitude: number) {
        points.push([latitude, longitude]);
      }
    },
    Size: class {},
    Point: class {},
    MarkerImage: class {},
    Marker: class {
      constructor(options: { title: string; clickable: boolean }) {
        marked(options.title, options.clickable);
      }
      setMap = setMap;
    },
  } as unknown as KakaoMaps);
  const { unmount } = render(
    <LocationPreview latitude={37.5} longitude={127.1} />,
  );
  expect(screen.getByRole("img", { name: "제보한 위치 지도" })).toBeVisible();
  await waitFor(() => expect(marked).toHaveBeenCalledTimes(1));
  expect(points).toEqual([[37.5, 127.1]]);
  expect(marked).toHaveBeenCalledWith("제보한 위치", false);
  unmount();
  expect(setMap).toHaveBeenCalledWith(null);
});

it("지도를 불러오지 못하면 좌표로 확인하라고 알린다", async () => {
  vi.mocked(loadMapSdk).mockRejectedValue(new Error("차단"));
  render(<LocationPreview latitude={37.5} longitude={127.1} />);
  expect(
    await screen.findByText(
      "지도를 불러오지 못했어요. 아래 좌표로 위치를 확인해 주세요.",
    ),
  ).toBeVisible();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
