import { cabbageShapes } from "../origin/ingredient-shapes";
import type { KakaoMaps } from "./sdk";

type MarkerKind = "shop" | "selected" | "picked";

const cabbage = cabbageShapes
  .map(({ d, fill }) => `<path d="${d}" fill="${fill}"/>`)
  .join("");

// 이미지 안에서도 동작 줄이기 설정을 따르도록 CSS 애니메이션을 쓴다.
const pop =
  "<style>@media(prefers-reduced-motion:no-preference){.pin{transform-origin:20px 46px;animation:pop .32s cubic-bezier(.34,1.4,.64,1)}@keyframes pop{from{transform:scale(.77)}}}</style>";

function markerSource(kind: MarkerKind) {
  const face =
    kind === "picked"
      ? '<path d="M20 11v16M12 19h16" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
      : `<circle cx="20" cy="19" r="13" fill="#fff"/><g transform="translate(9.6 8.6) scale(.65)">${cabbage}</g>`;
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48">${kind === "shop" ? "" : pop}<g class="pin"><path d="M20 46c-1.2 0-2-.6-3-1.8C9 35 3 28 3 19a17 17 0 0 1 34 0c0 9-6 16-14 25.2-1 1.2-1.8 1.8-3 1.8z" fill="${kind === "picked" ? "#2c7a34" : "#d93d27"}" stroke="#fff" stroke-width="2"/>${face}</g></svg>`,
  )}`;
}

export function markerImage(sdk: KakaoMaps, kind: MarkerKind) {
  const scale = kind === "shop" ? 1 : 1.3;
  return new sdk.MarkerImage(
    markerSource(kind),
    new sdk.Size(40 * scale, 48 * scale),
    { offset: new sdk.Point(20 * scale, 46 * scale) },
  );
}
