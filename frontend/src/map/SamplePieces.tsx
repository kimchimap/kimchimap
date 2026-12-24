import "./samples.css";
import { legendItems, markerSource } from "./marker-image";
import { MatchedBoard } from "../origin/OriginBoard";
import { kimchiIngredients } from "../origin/kimchi";

const both = [
  { id: kimchiIngredients.cabbage, name: "배추" },
  { id: kimchiIngredients.pepper, name: "고춧가루" },
];

// 소개와 튜토리얼에 쓰는 그림이다. 실제 가게 이름 대신 OO으로 적는다.
export function SamplePins() {
  return (
    <ul className="sample-pins">
      {legendItems.map(({ kind, name }) => (
        <li key={kind}>
          <img src={markerSource(kind)} alt="" width="40" height="48" />
          {name}
        </li>
      ))}
    </ul>
  );
}

export function SampleShop() {
  return (
    <div className="sample-shop">
      <span className="result-head">
        <strong>OO김치찌개집</strong>
        <span>240m</span>
      </span>
      <small>서울 중구 OO로 12</small>
      <MatchedBoard name="김치찌개" usage="찌개용" ingredients={both} />
    </div>
  );
}

// 검색 결과에서 고른 가게에 뜨는 안내다. 소개에서는 지도에 서는 핀도 함께 보여 준다.
export function SampleSearch({ pin = false }: { pin?: boolean }) {
  return (
    <div className="sample-search">
      {pin && (
        <img src={markerSource("picked")} alt="" width="40" height="48" />
      )}
      <div>
        <strong>OO손두부집</strong>
        <small>서울 중구 OO로 34</small>
        <span>
          <b>이 가게 제보하기</b>
          <i>선택 취소</i>
        </span>
      </div>
    </div>
  );
}
