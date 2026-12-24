import { useEffect, useEffectEvent, useRef, useState } from "react";
import { boundsOf, loadMapSdk, type KakaoMap, type KakaoMaps } from "./sdk";
import {
  legendItems,
  locationImage,
  markerImage,
  markerNames,
  markerSource,
  shopMarkerKind,
} from "./marker-image";
import type { Bounds, Center, RestaurantItem } from "./types";
export function MapCanvas({
  center,
  items,
  selected,
  onBounds,
  onSelect,
  picked,
  location,
  locating = false,
  onLocate,
}: {
  center: Center;
  items: RestaurantItem[];
  selected: string;
  onBounds: (bounds: Bounds) => void;
  onSelect: (id: string) => void;
  /** 검색 결과에서 고른, 아직 지도에 없는 가게. 그 자리에만 핀을 세운다. */
  picked?: (Center & { name: string }) | undefined;
  /** 현재 위치 보기로 확인한 내 위치. 파란 점으로 찍는다. */
  location?: Center | undefined;
  locating?: boolean;
  onLocate?: (() => void) | undefined;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [instance, setInstance] = useState<{ map: KakaoMap; sdk: KakaoMaps }>();
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("loading");
  const initial = useRef(center);
  const notifyBounds = useEffectEvent(onBounds);
  const select = useEffectEvent(onSelect);
  const key = import.meta.env.VITE_KAKAO_JAVASCRIPT_KEY ?? "";
  useEffect(() => {
    let cancelled = false;
    let release = () => {};
    void loadMapSdk(key)
      .then((sdk) => {
        if (cancelled || !node.current) return;
        const element = node.current;
        const map = new sdk.Map(element, {
          center: new sdk.LatLng(
            initial.current.latitude,
            initial.current.longitude,
          ),
          level: 5,
        });
        let timer = 0;
        const idle = () => {
          clearTimeout(timer);
          timer = window.setTimeout(() => notifyBounds(boundsOf(map)), 300);
        };
        sdk.event.addListener(map, "dragend", idle);
        sdk.event.addListener(map, "zoom_changed", idle);
        const resize = new ResizeObserver(() => {
          const current = map.getCenter();
          map.relayout();
          map.setCenter(current);
        });
        resize.observe(element);
        release = () => {
          clearTimeout(timer);
          resize.disconnect();
          sdk.event.removeListener(map, "dragend", idle);
          sdk.event.removeListener(map, "zoom_changed", idle);
          element.replaceChildren();
        };
        setInstance({ map, sdk });
        setStatus("ready");
        idle();
      })
      .catch(() => {
        if (!cancelled) setStatus(key ? "failed" : "missing");
      });
    return () => {
      cancelled = true;
      release();
    };
  }, [key, attempt]);
  useEffect(() => {
    if (!instance) return;
    instance.map.setCenter(
      new instance.sdk.LatLng(center.latitude, center.longitude),
    );
    notifyBounds(boundsOf(instance.map));
  }, [instance, center]);
  useEffect(() => {
    if (!instance) return;
    const { sdk, map } = instance;
    const markers = items
      .filter(
        (item) => item.id && item.latitude != null && item.longitude != null,
      )
      .map((item) => {
        const kind = shopMarkerKind(item.markerIngredientIds);
        const marker = new sdk.Marker({
          map,
          position: new sdk.LatLng(item.latitude!, item.longitude!),
          title: `${item.name ?? "가게"}, ${markerNames[kind]}`,
          clickable: true,
          image: markerImage(sdk, kind, item.id === selected),
        });
        marker.setZIndex(item.id === selected ? 10 : 1);
        marker.setOpacity(selected && item.id !== selected ? 0.65 : 1);
        const click = () => select(item.id!);
        sdk.event.addListener(marker, "click", click);
        return () => {
          sdk.event.removeListener(marker, "click", click);
          marker.setMap(null);
        };
      });
    return () => markers.forEach((remove) => remove());
  }, [instance, items, selected]);
  useEffect(() => {
    if (!instance || !selected) return;
    const item = items.find((item) => item.id === selected);
    if (item?.latitude == null || item.longitude == null) return;
    const previous = instance.map.getCenter();
    instance.map.setCenter(
      new instance.sdk.LatLng(item.latitude, item.longitude),
    );
    return () => instance.map.setCenter(previous);
  }, [instance, selected, items]);
  useEffect(() => {
    if (!instance || !picked) return;
    const marker = new instance.sdk.Marker({
      map: instance.map,
      position: new instance.sdk.LatLng(picked.latitude, picked.longitude),
      title: `검색한 가게 ${picked.name}`,
      clickable: false,
      image: markerImage(instance.sdk, "picked"),
    });
    marker.setZIndex(20);
    return () => marker.setMap(null);
  }, [instance, picked]);
  useEffect(() => {
    if (!instance || !location) return;
    const marker = new instance.sdk.Marker({
      map: instance.map,
      position: new instance.sdk.LatLng(location.latitude, location.longitude),
      title: "현재 위치",
      clickable: false,
      image: locationImage(instance.sdk),
    });
    marker.setZIndex(15);
    return () => marker.setMap(null);
  }, [instance, location]);
  return (
    <section className="map-pane" aria-label="가게 지도">
      <div ref={node} className="map-surface" aria-label="카카오 지도" />
      {status === "loading" && (
        <div className="map-skeleton">
          <p role="status" className="sr-only">
            지도를 불러오고 있어요.
          </p>
        </div>
      )}
      {status !== "ready" && status !== "loading" && (
        <div className="map-fallback" role="status">
          <strong>
            {status === "missing"
              ? "지도를 아직 연결하지 않았어요"
              : "지도를 불러오지 못했어요"}
          </strong>
          <p>지역을 고르면 목록에서 가게를 찾을 수 있어요.</p>
          {status === "failed" && (
            <button
              onClick={() => {
                setStatus("loading");
                setAttempt((value) => value + 1);
              }}
            >
              지도 다시 시도
            </button>
          )}
        </div>
      )}
      {instance && status === "ready" && (
        <ul className="map-legend" role="list" aria-label="지도 핀 안내">
          {legendItems.map(({ kind, name }) => (
            <li key={kind}>
              <img src={markerSource(kind)} alt="" />
              {name}
            </li>
          ))}
        </ul>
      )}
      {status !== "loading" && (
        <div className="map-tools">
          {instance && status === "ready" && (
            <div className="map-zoom" role="group" aria-label="지도 확대·축소">
              <button
                aria-label="지도 확대"
                onClick={() =>
                  instance.map.setLevel(
                    Math.max(1, instance.map.getLevel() - 1),
                  )
                }
              >
                ＋
              </button>
              <button
                aria-label="지도 축소"
                onClick={() =>
                  instance.map.setLevel(
                    Math.min(14, instance.map.getLevel() + 1),
                  )
                }
              >
                −
              </button>
            </div>
          )}
          {onLocate && (
            <button
              className="map-locate"
              aria-label="현재 위치 보기"
              aria-busy={locating || undefined}
              onClick={() => {
                if (!locating) onLocate();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="6.5" />
                <circle cx="12" cy="12" r="2.2" className="dot" />
                <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
              </svg>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
