import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { placeReportPath } from "../report/place";
import { SkeletonWord } from "../ui/Skeleton";
import { findRegisteredPlaces } from "./api";
import { findRegions, type Region } from "./sdk";
import type { Center } from "./types";
const regions: { name: string; center: Center }[] = [
  { name: "서울", center: { latitude: 37.5665, longitude: 126.978 } },
  { name: "부산", center: { latitude: 35.1796, longitude: 129.0756 } },
  { name: "대구", center: { latitude: 35.8714, longitude: 128.6014 } },
  { name: "인천", center: { latitude: 37.4563, longitude: 126.7052 } },
  { name: "광주", center: { latitude: 35.1595, longitude: 126.8526 } },
  { name: "대전", center: { latitude: 36.3504, longitude: 127.3845 } },
  { name: "울산", center: { latitude: 35.5395, longitude: 129.3114 } },
  { name: "세종", center: { latitude: 36.4801, longitude: 127.289 } },
  { name: "수원", center: { latitude: 37.2636, longitude: 127.0286 } },
  { name: "춘천", center: { latitude: 37.8813, longitude: 127.73 } },
  { name: "청주", center: { latitude: 36.6424, longitude: 127.489 } },
  { name: "홍성", center: { latitude: 36.6012, longitude: 126.6608 } },
  { name: "전주", center: { latitude: 35.8242, longitude: 127.148 } },
  { name: "무안", center: { latitude: 34.9905, longitude: 126.4817 } },
  { name: "안동", center: { latitude: 36.5684, longitude: 128.7294 } },
  { name: "창원", center: { latitude: 35.2279, longitude: 128.6811 } },
  { name: "제주", center: { latitude: 33.4996, longitude: 126.5312 } },
];
export function RegionSearch({
  onSelect,
  onOpen,
}: {
  onSelect: (center: Center) => void;
  /** 검색한 장소가 이미 지도에 올라온 가게일 때 그 가게를 연다. */
  onOpen: (restaurantId: string, center: Center) => void;
}) {
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<Region[]>([]);
  // 장소 ID별 가게 ID. 확인이 끝나기 전에는 비어 있다.
  const [registered, setRegistered] = useState<Record<string, string>>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  const key = import.meta.env.VITE_KAKAO_JAVASCRIPT_KEY ?? "";
  async function search() {
    const current = ++generation.current;
    setBusy(true);
    setResults([]);
    setNotice("");
    try {
      const found = await findRegions(keyword.trim(), key);
      if (current !== generation.current) return;
      setRegistered(undefined);
      setResults(found);
      if (!found.length) {
        setNotice(
          "찾지 못했어요. 다른 이름으로 검색하거나 지도에서 위치를 눌러 제보해 보세요.",
        );
        return;
      }
      const restaurants = found.filter((place) => place.restaurant);
      if (!restaurants.length) return;
      setBusy(false);
      // 확인하지 못해도 제보는 받는다. 같은 가게인지는 승인할 때 서버가 다시 본다.
      const known = await findRegisteredPlaces(restaurants).catch(() => ({}));
      if (current === generation.current) setRegistered(known);
    } catch {
      if (current === generation.current)
        setNotice(
          "지금은 지역을 검색할 수 없어요. 목록에서 지역을 고르거나 내 주변에서 찾아보세요.",
        );
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  return (
    <div className="region-search">
      <label className="sr-only" htmlFor="region-preset">
        기본 지역 선택
      </label>
      <select
        id="region-preset"
        defaultValue=""
        onChange={(event) => {
          const region = regions.find(
            (region) => region.name === event.target.value,
          );
          if (region) {
            generation.current++;
            setResults([]);
            setBusy(false);
            onSelect(region.center);
          }
        }}
      >
        <option value="" disabled>
          지역 선택
        </option>
        {regions.map((region) => (
          <option key={region.name}>{region.name}</option>
        ))}
      </select>
      {key && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void search();
          }}
        >
          <label className="sr-only" htmlFor="region-keyword">
            지역·가게 찾기
          </label>
          <input
            id="region-keyword"
            type="search"
            required
            maxLength={80}
            value={keyword}
            onChange={(event) => {
              generation.current++;
              setBusy(false);
              setResults([]);
              setNotice("");
              setKeyword(event.target.value);
            }}
            placeholder="지역·가게 이름 찾기"
          />
          <button disabled={busy || !keyword.trim()}>
            {busy ? "검색 중…" : "찾기"}
          </button>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {!!results.length && (
        <div className="region-results">
          <p>카카오 장소 검색 결과예요. 고르면 지도가 그곳으로 움직여요.</p>
          <ul>
            {results.map((region) => {
              const restaurantId = registered?.[region.id];
              return (
                <li key={region.id}>
                  <button
                    onClick={() => {
                      onSelect(region.center);
                      setResults([]);
                    }}
                  >
                    {region.name}
                    <small>{region.address}</small>
                  </button>
                  {region.restaurant &&
                    (!registered ? (
                      <SkeletonWord label="지도에 올라온 가게인지 확인하고 있어요." />
                    ) : restaurantId ? (
                      <button
                        className="place-action"
                        onClick={() => {
                          onOpen(restaurantId, region.center);
                          setResults([]);
                        }}
                      >
                        원산지 보기
                        <span className="sr-only">, {region.name}</span>
                      </button>
                    ) : (
                      <Link
                        className="place-action"
                        to={placeReportPath({
                          placeId: region.id,
                          name: region.name,
                          address: region.address,
                          ...region.center,
                          ...(region.phone ? { phone: region.phone } : {}),
                        })}
                      >
                        이 가게 제보하기
                        <span className="sr-only">, {region.name}</span>
                      </Link>
                    ))}
                </li>
              );
            })}
          </ul>
          <p>
            원산지 보기가 붙은 가게만 원산지를 확인한 곳이에요. 찾는 가게가
            없으면 지도에서 위치를 눌러 제보할 수 있어요.
          </p>
          <button onClick={() => setResults([])}>검색 결과 닫기</button>
        </div>
      )}
    </div>
  );
}
