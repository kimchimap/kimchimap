import { ApiError } from "../api/client";
import type { components } from "../api/generated";
import type { Region } from "./sdk";
import type { SearchRequest, SearchResult } from "./types";

/** 검색한 장소 가운데 이미 지도에 올라온 가게를 장소 ID별 가게 ID로 돌려준다. */
export async function findRegisteredPlaces(
  places: Region[],
): Promise<Record<string, string>> {
  const response = await fetch("/api/v1/restaurants/places", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      places: places.map((place) => ({
        placeId: place.id,
        name: place.name.slice(0, 200),
        latitude: place.center.latitude,
        longitude: place.center.longitude,
      })),
    }),
  });
  if (!response.ok) throw new ApiError(response.status);
  const found: components["schemas"]["RegisteredPlaces"] =
    await response.json();
  return Object.fromEntries(
    (found.items ?? []).flatMap((item) =>
      item.placeId && item.restaurantId
        ? [[item.placeId, item.restaurantId]]
        : [],
    ),
  );
}
export async function searchRestaurants(
  request: SearchRequest,
  signal: AbortSignal,
): Promise<SearchResult> {
  const response = await fetch("/api/v1/restaurants/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}
