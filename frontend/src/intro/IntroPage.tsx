import "./intro.css";
import { Link } from "react-router";
import { KakaoButton } from "../auth/KakaoButton";
import { SamplePins, SampleSearch, SampleShop } from "../map/SamplePieces";
import { markerSource } from "../map/marker-image";
import { OriginBoard } from "../origin/OriginBoard";
import { kimchiIngredients } from "../origin/kimchi";
import { Mascot } from "../ui/StatePanel";
import { Reveal } from "./Reveal";

const mapPins = ["both", "cabbage", "pepper"] as const;

function KakaoStart() {
  return <KakaoButton>카카오로 시작하기</KakaoButton>;
}

// 로그인하지 않은 사람에게 보이는 첫 화면이다. 지도와 가게 정보는 로그인한 뒤에 볼 수 있다.
export function IntroPage() {
  return (
    <main id="main-content" className="intro">
      <section className="intro-hero">
        <div>
          <Mascot />
          <h1>
            국산 김치를 쓰는 식당을 <br />
            지도에서 찾아요
          </h1>
          <p>
            국산 김치를 쓰는 가게를 이용자들이 직접 제보하고 함께 나누는
            지도예요.
          </p>
          <KakaoStart />
        </div>
        <div className="intro-map" aria-hidden="true">
          {mapPins.map((kind) => (
            <img key={kind} src={markerSource(kind)} alt="" />
          ))}
          <SampleShop />
        </div>
      </section>
      <Reveal className="intro-pins">
        <div>
          <h2>핀만 봐도 국산 재료를 알 수 있어요</h2>
          <p>
            배추만 국산인 가게, 고춧가루만 국산인 가게, 둘 다 국산인 가게를
            핀으로 구분해요.
          </p>
        </div>
        <SamplePins />
      </Reveal>
      <Reveal className="intro-feature">
        <div>
          <h2>이용자 제보로 정보가 모여요</h2>
          <p>
            가게에서 본 원산지 표시판을 사진으로 제보하면 확인을 거쳐 지도에
            올라가요. 누가 제보했는지도 함께 보여요.
          </p>
        </div>
        <div className="intro-example">
          <OriginBoard
            name="김치찌개"
            usage="찌개용"
            origins={[
              {
                ingredientId: kimchiIngredients.cabbage,
                ingredientName: "배추",
              },
              {
                ingredientId: kimchiIngredients.pepper,
                ingredientName: "고춧가루",
              },
            ]}
          />
          <dl>
            <dt>제보자</dt>
            <dd>김치러버</dd>
            <dt>확인한 날</dt>
            <dd>2026. 12. 3.</dd>
          </dl>
        </div>
      </Reveal>
      <Reveal className="intro-feature is-flipped">
        <div>
          <h2>지도에 없는 가게는 제보해 주세요</h2>
          <p>
            가게 이름을 검색해 고르고 원산지 표시판 사진을 올리면 돼요. 이름과
            주소는 적지 않아도 돼요. 관리자가 확인한 뒤 지도에 올려요.
          </p>
        </div>
        <div className="intro-example" aria-hidden="true">
          <SampleSearch pin />
        </div>
      </Reveal>
      <Reveal className="intro-closing">
        <h2>우리 동네 국산 김치 가게를 찾아보세요</h2>
        <KakaoStart />
        <Link to="/about/data">정보 확인 기준</Link>
      </Reveal>
    </main>
  );
}
