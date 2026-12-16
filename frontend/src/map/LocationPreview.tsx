import { useEffect, useRef, useState } from "react";
import { markerImage } from "./marker-image";
import { loadMapSdk } from "./sdk";

// 제보한 위치 한 곳만 보여 주는 작은 지도. 지도를 못 불러와도 좌표 글은 화면에 따로 있다.
export function LocationPreview({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const key = import.meta.env.VITE_KAKAO_JAVASCRIPT_KEY ?? "";
  useEffect(() => {
    let cancelled = false;
    let release = () => {};
    void loadMapSdk(key)
      .then((sdk) => {
        const element = node.current;
        if (cancelled || !element) return;
        const position = new sdk.LatLng(latitude, longitude);
        const map = new sdk.Map(element, { center: position, level: 3 });
        const marker = new sdk.Marker({
          map,
          position,
          title: "제보한 위치",
          clickable: false,
          image: markerImage(sdk, "picked"),
        });
        release = () => {
          marker.setMap(null);
          element.replaceChildren();
        };
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      release();
    };
  }, [key, latitude, longitude]);
  if (failed)
    return (
      <p className="admin-note">
        지도를 불러오지 못했어요. 아래 좌표로 위치를 확인해 주세요.
      </p>
    );
  return (
    <div
      ref={node}
      className="location-preview"
      role="img"
      aria-label="제보한 위치 지도"
    />
  );
}
