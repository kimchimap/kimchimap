import { expect, it } from "vitest";
import { placeReportPath, placeUrl, readLocation, readPlace } from "./place";

const place = {
  placeId: "12345",
  name: "가상 테스트 & 김치?찜",
  address: "서울 테스트구 테스트로 1 #2",
  latitude: 37.5665,
  longitude: 126.978,
};
const read = (path: string) =>
  readPlace(new URLSearchParams(path.split("?")[1]));

it("고른 가게를 주소에 담았다가 그대로 읽는다", () => {
  expect(read(placeReportPath({ ...place, phone: "02-123-4567" }))).toEqual({
    ...place,
    phone: "02-123-4567",
  });
});

it("서버가 받지 않는 전화번호는 넘기지 않는다", () => {
  expect(read(placeReportPath({ ...place, phone: "문의 바람" }))).toEqual(
    place,
  );
  expect(read(placeReportPath({ ...place, phone: "1234" }))).toEqual(place);
});

it("장소 ID, 이름, 주소, 위치 가운데 하나라도 어긋나면 고른 가게로 보지 않는다", () => {
  const broken = (change: Record<string, string>) => {
    const params = new URLSearchParams(
      placeReportPath(place).split("?")[1] ?? "",
    );
    for (const [key, value] of Object.entries(change)) params.set(key, value);
    return readPlace(params);
  };
  expect(broken({ placeId: "12a" })).toBeUndefined();
  expect(broken({ name: " " })).toBeUndefined();
  expect(broken({ name: "가".repeat(201) })).toBeUndefined();
  expect(broken({ address: "" })).toBeUndefined();
  expect(broken({ latitude: "126.978", longitude: "37.5665" })).toBeUndefined();
});

it("위치만 있는 주소는 위치로만 읽는다", () => {
  const params = new URLSearchParams("latitude=37.5665&longitude=126.978");
  expect(readPlace(params)).toBeUndefined();
  expect(readLocation(params)).toEqual({
    latitude: 37.5665,
    longitude: 126.978,
  });
  expect(readLocation(new URLSearchParams("latitude=37.5"))).toBeUndefined();
});

it("카카오맵 주소는 장소 ID로만 만든다", () => {
  expect(placeUrl("12345")).toBe("https://place.map.kakao.com/12345");
});
