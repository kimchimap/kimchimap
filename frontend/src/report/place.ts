// 카카오 장소 검색에서 고른 가게. 제보자가 이름과 주소를 다시 적지 않도록 그대로 넘긴다.
export interface SearchedPlace {
  placeId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  phone?: string;
}

function validPhone(phone: string) {
  const digits = phone.replace(/[()\-\s]/g, "");
  return /^[+0-9()\-\s]{1,64}$/.test(phone) && /^\+?[0-9]{8,15}$/.test(digits);
}

export function placeReportPath(place: SearchedPlace) {
  const params = new URLSearchParams({
    placeId: place.placeId,
    name: place.name,
    address: place.address,
    latitude: String(place.latitude),
    longitude: String(place.longitude),
  });
  if (place.phone && validPhone(place.phone)) params.set("phone", place.phone);
  return `/reports/new?${params}`;
}

export function readLocation(params: URLSearchParams) {
  const latitude = Number(params.get("latitude")),
    longitude = Number(params.get("longitude"));
  return params.has("latitude") &&
    params.has("longitude") &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= 32 &&
    latitude <= 39.5 &&
    longitude >= 124 &&
    longitude <= 132
    ? { latitude, longitude }
    : undefined;
}

export function readPlace(params: URLSearchParams): SearchedPlace | undefined {
  const location = readLocation(params);
  const placeId = params.get("placeId") ?? "",
    name = (params.get("name") ?? "").trim(),
    address = (params.get("address") ?? "").trim(),
    phone = (params.get("phone") ?? "").trim();
  if (
    !location ||
    !/^[0-9]{1,20}$/.test(placeId) ||
    !name ||
    name.length > 200 ||
    !address ||
    address.length > 500
  )
    return undefined;
  return {
    placeId,
    name,
    address,
    ...location,
    ...(validPhone(phone) ? { phone } : {}),
  };
}

export function placeUrl(placeId: string) {
  return `https://place.map.kakao.com/${encodeURIComponent(placeId)}`;
}
