import { expect, it, vi } from "vitest";
import { cabbageShapes, pepperShapes } from "../origin/ingredient-shapes";
import { kimchiIngredients } from "../origin/kimchi";
import {
  legendItems,
  markerImage,
  markerNames,
  markerSource,
  shopMarkerKind,
} from "./marker-image";
import type { KakaoMaps } from "./sdk";

const { cabbage, pepper } = kimchiIngredients;
const svg = (source: string) =>
  decodeURIComponent(source.replace("data:image/svg+xml,", ""));
const draws = (source: string, shapes: typeof cabbageShapes) =>
  shapes.every(({ d }) => svg(source).includes(d));

it("서버가 알려 준 국내산 재료로만 핀 종류를 고른다", () => {
  expect(shopMarkerKind([cabbage])).toBe("cabbage");
  expect(shopMarkerKind([pepper])).toBe("pepper");
  expect(shopMarkerKind([pepper, cabbage])).toBe("both");
  expect(shopMarkerKind([])).toBe("none");
  expect(shopMarkerKind(undefined)).toBe("none");
  expect(shopMarkerKind(["00000000-0000-4000-8000-000000000003"])).toBe("none");
});

it("핀마다 몸통 색과 재료 그림이 함께 달라진다", () => {
  const cabbagePin = markerSource("cabbage");
  expect(svg(cabbagePin)).toContain('fill="#2c7a34"');
  expect(svg(cabbagePin)).not.toContain('fill="#d93d27"');
  expect(draws(cabbagePin, cabbageShapes)).toBe(true);
  expect(draws(cabbagePin, pepperShapes)).toBe(false);

  const pepperPin = markerSource("pepper");
  expect(svg(pepperPin)).toContain('fill="#d93d27"');
  expect(svg(pepperPin)).not.toContain('fill="#2c7a34"');
  expect(draws(pepperPin, pepperShapes)).toBe(true);
  expect(draws(pepperPin, cabbageShapes)).toBe(false);

  const bothPin = markerSource("both");
  expect(svg(bothPin)).toContain('fill="#2c7a34"');
  expect(svg(bothPin)).toContain('fill="#d93d27" clip-path="url(#right)"');
  expect(draws(bothPin, cabbageShapes)).toBe(true);
  expect(draws(bothPin, pepperShapes)).toBe(true);
});

it("국내산 재료가 없는 가게는 재료 그림 없는 회색 핀으로 그린다", () => {
  const neutral = markerSource("none");
  expect(svg(neutral)).toContain('fill="#646a73"');
  expect(svg(neutral)).not.toMatch(/#2c7a34|#d93d27/);
  expect(draws(neutral, cabbageShapes)).toBe(false);
  expect(draws(neutral, pepperShapes)).toBe(false);
});

it("제보할 위치 핀은 재료 색을 쓰지 않는다", () => {
  expect(svg(markerSource("picked"))).toContain('fill="#25282d"');
  expect(svg(markerSource("picked"))).not.toMatch(/#2c7a34|#d93d27/);
});

it("핀 이름과 범례는 재료를 한국어로 알려 준다", () => {
  expect(markerNames).toEqual({
    cabbage: "배추 국내산",
    pepper: "고춧가루 국내산",
    both: "배추와 고춧가루 국내산",
    none: "국내산으로 확인된 재료 없음",
  });
  expect(legendItems.map((item) => item.name)).toEqual([
    "배추 국산",
    "고춧가루 국산",
    "둘 다 국산",
  ]);
});

it("같은 종류의 핀 이미지는 한 번만 만들고 고른 핀은 1.3배로 키운다", () => {
  const created = vi.fn();
  const sdk = {
    MarkerImage: class {
      constructor(source: string, size: { width: number; height: number }) {
        created(source, size);
      }
    },
    Size: class {
      constructor(
        public width: number,
        public height: number,
      ) {}
    },
    Point: class {},
  } as unknown as KakaoMaps;
  const first = markerImage(sdk, "cabbage");
  expect(markerImage(sdk, "cabbage")).toBe(first);
  expect(markerImage(sdk, "pepper")).not.toBe(first);
  const selected = markerImage(sdk, "cabbage", true);
  expect(selected).not.toBe(first);
  expect(markerImage(sdk, "cabbage", true)).toBe(selected);
  expect(created).toHaveBeenCalledTimes(3);
  expect(created.mock.calls[0]![1]).toMatchObject({ width: 40, height: 48 });
  expect(created.mock.calls[2]![1]).toMatchObject({
    width: 40 * 1.3,
    height: 48 * 1.3,
  });
  expect(svg(created.mock.calls[0]![0])).not.toContain("animation");
  expect(svg(created.mock.calls[2]![0])).toContain("animation:pop");
});
