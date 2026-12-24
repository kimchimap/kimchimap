import { cabbageShapes, pepperShapes } from "../origin/ingredient-shapes";
import { kimchiIngredients } from "../origin/kimchi";
import type { KakaoMaps } from "./sdk";

export type ShopMarkerKind = "cabbage" | "pepper" | "both" | "none";
type MarkerKind = ShopMarkerKind | "picked";

// styles.css의 --leaf-deep, --pepper, --ink, --ink-soft와 같은 값이다. 이미지 안에서는 CSS 변수를 읽지 못한다.
const leaf = "#2c7a34";
const red = "#d93d27";
const ink = "#25282d";
const gray = "#646a73";
const pin =
  "M20 46c-1.2 0-2-.6-3-1.8C9 35 3 28 3 19a17 17 0 0 1 34 0c0 9-6 16-14 25.2-1 1.2-1.8 1.8-3 1.8z";

export const markerNames: Record<ShopMarkerKind, string> = {
  cabbage: "배추 국내산",
  pepper: "고춧가루 국내산",
  both: "배추와 고춧가루 국내산",
  none: "국내산으로 확인된 재료 없음",
};
export const legendItems: { kind: ShopMarkerKind; name: string }[] = [
  { kind: "cabbage", name: "배추 국산" },
  { kind: "pepper", name: "고춧가루 국산" },
  { kind: "both", name: "둘 다 국산" },
];

// 서버가 같은 품목에서 국내산으로 확인한 재료만 믿고, 값이 없으면 국내산으로 그리지 않는다.
export function shopMarkerKind(ingredientIds?: string[]): ShopMarkerKind {
  const cabbage = ingredientIds?.includes(kimchiIngredients.cabbage);
  const pepper = ingredientIds?.includes(kimchiIngredients.pepper);
  if (cabbage && pepper) return "both";
  return cabbage ? "cabbage" : pepper ? "pepper" : "none";
}

function glyph(shapes: typeof cabbageShapes, x: number, scale: number) {
  const paths = shapes
    .map(({ d, fill }) => `<path d="${d}" fill="${fill}"/>`)
    .join("");
  return `<g transform="translate(${x - 16 * scale} ${19 - 16 * scale}) scale(${scale})">${paths}</g>`;
}

const bodies: Record<MarkerKind, string> = {
  cabbage: `<path d="${pin}" fill="${leaf}"/>`,
  pepper: `<path d="${pin}" fill="${red}"/>`,
  both: `<clipPath id="right"><path d="M20 0h20v48H20z"/></clipPath><path d="${pin}" fill="${leaf}"/><path d="${pin}" fill="${red}" clip-path="url(#right)"/>`,
  none: `<path d="${pin}" fill="${gray}"/>`,
  picked: `<path d="${pin}" fill="${ink}"/>`,
};
const circle = '<circle cx="20" cy="19" r="13" fill="#fff"/>';
const faces: Record<MarkerKind, string> = {
  cabbage: circle + glyph(cabbageShapes, 20, 0.65),
  pepper: circle + glyph(pepperShapes, 20, 0.65),
  both: circle + glyph(cabbageShapes, 14, 0.44) + glyph(pepperShapes, 26, 0.44),
  none: circle,
  picked:
    '<path d="M20 11v16M12 19h16" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
};

// 이미지 안에서도 동작 줄이기 설정을 따르도록 CSS 애니메이션을 쓴다.
const pop =
  "<style>@media(prefers-reduced-motion:no-preference){.pin{transform-origin:20px 46px;animation:pop .32s cubic-bezier(.34,1.4,.64,1)}@keyframes pop{from{transform:scale(.77)}}}</style>";

export function markerSource(kind: MarkerKind, animated = false) {
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48">${animated ? pop : ""}<g class="pin">${bodies[kind]}<path d="${pin}" fill="none" stroke="#fff" stroke-width="2"/>${faces[kind]}</g></svg>`,
  )}`;
}

// styles.css의 --location과 같은 값이다.
const locationBlue = "#2f6fed";
const locationSource = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="${locationBlue}" opacity=".22"/><circle cx="22" cy="22" r="9" fill="#fff"/><circle cx="22" cy="22" r="6.5" fill="${locationBlue}"/></svg>`,
)}`;

const images = new WeakMap<KakaoMaps, Map<string, object>>();

/** 현재 위치에 찍는 파란 점. 가게 핀과 달리 가운데가 좌표에 온다. */
export function locationImage(sdk: KakaoMaps) {
  let cache = images.get(sdk);
  if (!cache) images.set(sdk, (cache = new Map()));
  let image = cache.get("location");
  if (!image) {
    image = new sdk.MarkerImage(locationSource, new sdk.Size(44, 44), {
      offset: new sdk.Point(22, 22),
    });
    cache.set("location", image);
  }
  return image;
}

// 종류와 선택 여부가 같은 핀은 지도 SDK마다 한 번만 만든다.
export function markerImage(
  sdk: KakaoMaps,
  kind: MarkerKind,
  selected = false,
) {
  const large = selected || kind === "picked";
  const key = `${kind}:${large}`;
  let cache = images.get(sdk);
  if (!cache) images.set(sdk, (cache = new Map()));
  let image = cache.get(key);
  if (!image) {
    const scale = large ? 1.3 : 1;
    image = new sdk.MarkerImage(
      markerSource(kind, large),
      new sdk.Size(40 * scale, 48 * scale),
      { offset: new sdk.Point(20 * scale, 46 * scale) },
    );
    cache.set(key, image);
  }
  return image;
}
