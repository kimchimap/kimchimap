import type { components } from "./generated";
import { authenticatedFetch } from "../auth/session";
import { ApiError } from "./error";

export { ApiError };

// 가게 정보는 로그인한 회원에게만 준다.
export async function getRestaurant(
  id: string,
  signal?: AbortSignal,
): Promise<components["schemas"]["RestaurantDetail"]> {
  const response = await authenticatedFetch(
    `/api/v1/restaurants/${encodeURIComponent(id)}`,
    signal ? { signal } : {},
  );
  return response.json() as Promise<components["schemas"]["RestaurantDetail"]>;
}

export async function getSystemStatus(
  signal?: AbortSignal,
): Promise<components["schemas"]["SystemStatus"]> {
  const response = await fetch(
    "/api/v1/system/status",
    signal ? { signal } : {},
  );
  if (!response.ok) throw new ApiError(response.status);
  return response.json() as Promise<components["schemas"]["SystemStatus"]>;
}
