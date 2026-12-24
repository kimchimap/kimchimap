import "./map.css";
import { searchRestaurants } from "./api";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { ApiError, getSystemStatus } from "../api/client";
import { usages } from "../report/api";
import { placeReportPath, type SearchedPlace } from "../report/place";
import { RestaurantDetail } from "../restaurant/RestaurantDetail";
import { MapCanvas } from "./MapCanvas";
import { RegionSearch } from "./RegionSearch";
import { Tutorial } from "./Tutorial";
import { rememberTutorialSeen, tutorialSeen } from "./tutorial-storage";
import { OriginFilters } from "./OriginFilters";
import { defaultKimchiFilters, domesticIngredients } from "./kimchi-filters";
import { MatchedBoard } from "../origin/OriginBoard";
import {
  initialCenter,
  type Bounds,
  type Center,
  type Filters,
  type SearchRequest,
} from "./types";
import { Skeleton, SkeletonWord } from "../ui/Skeleton";
const defaultRadiusMeters = 3000;
function distanceText(meters?: number) {
  if (meters == null) return "거리 미상";
  return meters < 1000
    ? `${Math.round(meters)}m`
    : `${(meters / 1000).toFixed(1)}km`;
}

export function MapPage() {
  const [center, setCenter] = useState(initialCenter);
  const [bounds, setBounds] = useState<Bounds>();
  const [mode, setMode] = useState<"bounds" | "radius">("bounds");
  const [radius, setRadius] = useState(defaultRadiusMeters);
  const [filters, setFilters] = useState<Filters>(defaultKimchiFilters);
  // 검색 결과에서 고른, 아직 지도에 없는 가게. 지도를 눌러 위치를 고르는 길은 없다.
  const [pickedPlace, setPickedPlace] = useState<SearchedPlace>();
  const [selected, setSelected] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [locationNotice, setLocationNotice] = useState("");
  const [locating, setLocating] = useState(false);
  const [tutorial, setTutorial] = useState(() => !tutorialSeen());
  const generation = useRef(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const returnTarget = useRef("");
  const dragStart = useRef(0);
  const dragged = useRef(false);
  const sheet = useRef<HTMLElement>(null);
  function dragSheet(distance: number | null) {
    const element = sheet.current;
    if (!element) return;
    element.toggleAttribute("data-dragging", distance !== null);
    element.style.setProperty("--drag", `${distance ?? 0}px`);
  }
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (selected) closeButton.current?.focus();
    else if (returnTarget.current) {
      const target = document.getElementById(
        `restaurant-result-${returnTarget.current}`,
      );
      (target ?? listHeading.current)?.focus();
      returnTarget.current = "";
    }
  }, [selected]);
  const request = useMemo<SearchRequest>(
    () => ({
      ...filters,
      ...(mode === "bounds" && bounds
        ? { bounds }
        : {
            center,
            radiusMeters: mode === "radius" ? radius : defaultRadiusMeters,
          }),
      limit: 50,
    }),
    [filters, mode, bounds, center, radius],
  );
  const results = useInfiniteQuery({
    queryKey: ["restaurant-search", request],
    queryFn: ({ signal, pageParam }) =>
      searchRestaurants(
        { ...request, ...(pageParam ? { cursor: pageParam } : {}) },
        signal,
      ),
    initialPageParam: "",
    getNextPageParam: (last, pages) =>
      pages.reduce((total, page) => total + (page.items?.length ?? 0), 0) >= 200
        ? undefined
        : last.nextCursor || undefined,
    retry: false,
  });
  const items = useMemo(
    () => results.data?.pages.flatMap((page) => page.items ?? []) ?? [],
    [results.data],
  );
  const last = results.data?.pages.at(-1);
  const status = useQuery({
    queryKey: ["system-status"],
    queryFn: ({ signal }) => getSystemStatus(signal),
    retry: false,
  });
  function moveTo(next: Center) {
    generation.current++;
    setLocating(false);
    setLocationNotice("");
    returnTarget.current = "";
    setSelected("");
    setPickedPlace(undefined);
    setCenter({ latitude: next.latitude, longitude: next.longitude });
    setBounds(undefined);
  }
  function locate() {
    if (!navigator.geolocation) {
      setLocationNotice(
        "이 브라우저에서는 현재 위치를 확인할 수 없어요. 지역을 골라 주세요.",
      );
      return;
    }
    const current = ++generation.current;
    setLocating(true);
    setLocationNotice("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (current !== generation.current) return;
        moveTo({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setMode("radius");
      },
      (error) => {
        if (current !== generation.current) return;
        setLocating(false);
        setLocationNotice(
          error.code === 1
            ? "위치 권한이 꺼져 있어요. 지역을 고르거나 지도를 움직여 찾아보세요."
            : error.code === 3
              ? "위치를 찾는 데 시간이 너무 오래 걸려요. 다시 시도하거나 지역을 골라 주세요."
              : "현재 위치를 확인하지 못했어요. 지역을 골라 주세요.",
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }
  function select(id: string) {
    returnTarget.current = id;
    setSelected(id);
    setExpanded(true);
  }
  function close() {
    setSelected("");
  }
  return (
    <main
      id="main-content"
      className={`map-page ${selected ? "has-selection" : ""} ${pickedPlace ? "has-place" : ""}`}
    >
      <h1 className="sr-only">우리 동네 김치 지도</h1>
      <div className="map-controls">
        <div className="search-toolbar">
          <RegionSearch
            onSelect={moveTo}
            onOpen={(id, place) => {
              moveTo(place);
              select(id);
            }}
            onPlace={(place) => {
              moveTo(place);
              setPickedPlace(place);
            }}
          />
          <button onClick={locate} disabled={locating}>
            {locating ? "위치 확인 중…" : "내 주변 찾기"}
          </button>
        </div>
        <OriginFilters
          value={filters}
          onApply={(value) => {
            setFilters(value);
            setSelected("");
          }}
        >
          <label>
            검색 범위
            <select
              value={mode}
              onChange={(event) =>
                setMode(event.target.value as "bounds" | "radius")
              }
            >
              <option value="bounds">현재 지도 영역</option>
              <option value="radius">선택 지역 중심 반경</option>
            </select>
          </label>
          {mode === "radius" && (
            <label>
              반경
              <select
                value={radius}
                onChange={(event) => setRadius(Number(event.target.value))}
              >
                <option value={1000}>1km</option>
                <option value={3000}>3km</option>
                <option value={10000}>10km</option>
                <option value={50000}>50km</option>
              </select>
            </label>
          )}
        </OriginFilters>
        {locationNotice && (
          <p role="status" className="location-notice">
            {locationNotice}
          </p>
        )}
        {pickedPlace && (
          <section aria-label="검색한 가게" className="location-notice">
            <h2>{pickedPlace.name}</h2>
            <p className="place-address">{pickedPlace.address}</p>
            <p className="place-note">
              아직 지도에 없는 가게예요. 원산지 표시판 사진으로 제보할 수
              있어요.
            </p>
            <Link to={placeReportPath(pickedPlace)}>이 가게 제보하기</Link>
            <button onClick={() => setPickedPlace(undefined)}>선택 취소</button>
          </section>
        )}
      </div>
      <div className={`map-workspace ${expanded ? "sheet-expanded" : ""}`}>
        <MapCanvas
          center={center}
          items={items}
          selected={selected}
          onBounds={(next) => {
            if (!selected) setBounds(next);
          }}
          onSelect={(id) => {
            setPickedPlace(undefined);
            select(id);
          }}
          picked={pickedPlace}
        />
        <section
          ref={sheet}
          className="results-sheet"
          aria-label={selected ? "선택한 가게 상세" : "가게 검색 결과"}
        >
          <button
            className="sheet-handle"
            aria-expanded={expanded}
            onPointerDown={(event) => {
              dragStart.current = event.clientY;
              dragged.current = false;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                dragSheet(event.clientY - dragStart.current);
            }}
            onPointerCancel={() => dragSheet(null)}
            onPointerUp={(event) => {
              dragSheet(null);
              const delta = event.clientY - dragStart.current;
              if (Math.abs(delta) > 30) {
                dragged.current = true;
                setExpanded(delta < 0);
              }
            }}
            onClick={() => {
              if (!dragged.current) setExpanded((value) => !value);
              dragged.current = false;
            }}
          >
            <span className="sr-only">
              {expanded ? "목록·상세 접기" : "목록·상세 펼치기"}
            </span>
          </button>
          <div
            key={selected ? "detail" : "list"}
            className={`sheet-content ${selected ? "enter-detail" : "enter-list"}`}
          >
            {selected ? (
              <>
                <button ref={closeButton} onClick={close}>
                  목록으로 돌아가기
                </button>
                <RestaurantDetail id={selected} />
              </>
            ) : (
              <>
                <div className="section-heading">
                  <h2 ref={listHeading} tabIndex={-1}>
                    주변 가게{" "}
                    {results.isPending ? (
                      <SkeletonWord />
                    ) : (
                      <span>{items.length}곳</span>
                    )}
                  </h2>
                  <button
                    onClick={() => void results.refetch()}
                    disabled={results.isFetching}
                  >
                    다시 검색
                  </button>
                </div>
                <p
                  className={
                    status.isError ? "connection" : "connection sr-only"
                  }
                  role="status"
                >
                  {status.isPending
                    ? "서버 연결을 확인하고 있어요."
                    : status.isError
                      ? "서버에 연결하지 못했어요."
                      : "서버에 연결됐어요."}
                  {status.isError && (
                    <button onClick={() => void status.refetch()}>
                      다시 시도
                    </button>
                  )}
                </p>
                {!bounds && mode === "bounds" && (
                  <p className="search-scope">
                    선택 지역 중심 {defaultRadiusMeters / 1000}km 안의 가게를
                    보여드려요.
                  </p>
                )}
                {results.isPending ? (
                  <Skeleton
                    shape="cards"
                    label="조건에 맞는 가게를 찾고 있어요."
                  />
                ) : results.isError ? (
                  <div role="alert">
                    <p>
                      {results.error instanceof ApiError &&
                      results.error.status === 429
                        ? "검색이 몰리고 있어요. 잠시 후 다시 검색해 주세요."
                        : "가게를 불러오지 못했어요. 다시 검색해 주세요."}
                    </p>
                  </div>
                ) : (
                  <>
                    {last?.zoomRequired && (
                      <p role="status">
                        찾는 범위가 너무 넓어요. 지도를 확대하거나 반경을 줄여
                        주세요.
                      </p>
                    )}
                    {!items.length && !last?.zoomRequired && (
                      <div className="empty-message">
                        <h3>조건에 맞는 가게가 없어요</h3>
                        <p>
                          다른 지역으로 옮기거나 원산지 조건을 바꿔 보세요. 아직
                          확인하지 못한 가게는 나오지 않아요.
                        </p>
                      </div>
                    )}
                    {(last?.truncated || last?.nextCursor) && (
                      <p className="data-notice">
                        일부만 먼저 보여드려요. 지도와 목록에는 같은 가게가
                        나와요.
                      </p>
                    )}
                    {last?.notice && <p>{last.notice}</p>}
                    <ol className="restaurant-results">
                      {items.map((item) => (
                        <li key={item.id}>
                          <button
                            id={`restaurant-result-${item.id}`}
                            onClick={() => item.id && select(item.id)}
                          >
                            <span className="result-head">
                              <strong>{item.name}</strong>
                              <span>{distanceText(item.distanceMeters)}</span>
                            </span>
                            <small>{item.address}</small>
                            {item.matchedScopes?.length ? (
                              item.matchedScopes.map((scope) => (
                                <MatchedBoard
                                  key={`${scope.groupIndex}-${scope.id}`}
                                  name={scope.name ?? "품목 이름 없음"}
                                  usage={
                                    usages[scope.usage ?? ""] ?? "용도 미확인"
                                  }
                                  ingredients={domesticIngredients(
                                    filters,
                                    scope.groupIndex,
                                  )}
                                />
                              ))
                            ) : (
                              <small>원산지는 가게를 눌러 확인해 보세요</small>
                            )}
                          </button>
                        </li>
                      ))}
                    </ol>
                    {results.isFetchingNextPage && (
                      <Skeleton
                        shape="more-cards"
                        label="가게를 더 불러오고 있어요."
                      />
                    )}
                    {results.hasNextPage && (
                      <button
                        className="load-more"
                        disabled={results.isFetchingNextPage}
                        onClick={() => void results.fetchNextPage()}
                      >
                        {results.isFetchingNextPage
                          ? "더 불러오고 있어요"
                          : "가게 더 보기"}
                      </button>
                    )}
                    {items.length >= 200 && (
                      <p>
                        200곳까지 보여드렸어요. 더 찾으려면 지도를 확대하거나
                        조건을 좁혀 주세요.
                      </p>
                    )}
                  </>
                )}
                <div className="data-notice">
                  <p>
                    정보가 없다고 해서 수입산이라는 뜻은 아니에요. 원산지 정보가
                    식품의 위생이나 안전성을 인증하는 것도 아니에요.
                  </p>
                  <Link to="/about/data">정보 확인 기준</Link>
                  <button type="button" onClick={() => setTutorial(true)}>
                    이용 방법 다시 보기
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
      {tutorial && (
        <Tutorial
          onClose={() => {
            rememberTutorialSeen();
            setTutorial(false);
          }}
        />
      )}
    </main>
  );
}
