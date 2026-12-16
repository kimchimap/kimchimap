import type { components } from "../api/generated";
import { authenticatedFetch } from "../auth/session";
export type AdminRestaurant = components["schemas"]["RestaurantAdminView"];
export type RestaurantCorrection =
  components["schemas"]["RestaurantCorrectionRequest"];
export async function getAdminRestaurant(
  id: string,
  signal: AbortSignal,
): Promise<AdminRestaurant> {
  return (
    await authenticatedFetch(
      `/api/v1/admin/restaurants/${encodeURIComponent(id)}`,
      { signal },
    )
  ).json();
}
export async function correctRestaurant(
  id: string,
  input: RestaurantCorrection,
): Promise<AdminRestaurant> {
  return (
    await authenticatedFetch(
      `/api/v1/admin/restaurants/${encodeURIComponent(id)}/corrections`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      },
    )
  ).json();
}
export function correctionDraft(view: AdminRestaurant): RestaurantCorrection {
  return {
    expectedVersion: view.version!,
    name: view.snapshot?.name ?? "",
    address: view.snapshot?.address ?? "",
    businessStatus: view.snapshot?.businessStatus ?? "UNKNOWN",
    ...(view.snapshot?.latitude != null
      ? { latitude: view.snapshot.latitude }
      : {}),
    ...(view.snapshot?.longitude != null
      ? { longitude: view.snapshot.longitude }
      : {}),
    phone: view.snapshot?.phone ?? "",
    reason: "",
    locationReviewed: false,
    businessPhoneReviewed: false,
  };
}
export async function findAdminRestaurants(
  name: string,
  signal: AbortSignal,
): Promise<components["schemas"]["RestaurantAdminSearchResult"]> {
  return (
    await authenticatedFetch(
      `/api/v1/admin/restaurants?${new URLSearchParams({ name })}`,
      { signal },
    )
  ).json();
}
// 화면에서 먼저 막는 입력 오류. 열쇠는 칸의 id다.
export function correctionErrors(
  value: RestaurantCorrection,
): Record<string, string> {
  const found: Record<string, string> = {};
  if (!value.name.trim()) found["correction-name"] = "가게 이름을 적어 주세요.";
  if (!value.address.trim())
    found["correction-address"] = "가게 주소를 적어 주세요.";
  const { latitude, longitude } = value;
  if ((latitude === undefined) !== (longitude === undefined))
    found[
      latitude === undefined ? "correction-latitude" : "correction-longitude"
    ] = "위도와 경도를 함께 적어 주세요.";
  if (latitude !== undefined && !(latitude >= 32 && latitude <= 39.5))
    found["correction-latitude"] = "위도는 32에서 39.5 사이로 적어 주세요.";
  if (longitude !== undefined && !(longitude >= 124 && longitude <= 132))
    found["correction-longitude"] = "경도는 124에서 132 사이로 적어 주세요.";
  if (!value.locationReviewed)
    found["correction-location-reviewed"] =
      "이 확인에 체크해야 반영할 수 있어요.";
  if (value.phone?.trim() && !value.businessPhoneReviewed)
    found["correction-phone-reviewed"] = "이 확인에 체크해야 반영할 수 있어요.";
  return found;
}
