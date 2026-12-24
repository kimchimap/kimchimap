import "./intro.css";
import { Link } from "react-router";
import { ExamplePins, ExampleSearch, ExampleShop } from "../map/ExamplePieces";
import { markerSource } from "../map/marker-image";
import { OriginBoard } from "../origin/OriginBoard";
import { kimchiIngredients } from "../origin/kimchi";
import { Mascot } from "../ui/StatePanel";

const mapPins = ["both", "cabbage", "pepper"] as const;

function KakaoStart() {
  return (
    <a className="login-button" href="/api/v1/auth/login/kakao">
      카카오로 시작하기
    </a>
  );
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
            배추와 고춧가루가 국내산으로 확인된 가게만 모았어요. 로그인하면 우리
            동네 지도를 바로 볼 수 있어요.
          </p>
          <KakaoStart />
          <p className="intro-note">
            로그인할 때 카카오 회원 식별 정보만 사용해요.
          </p>
        </div>
        <div className="intro-map" aria-hidden="true">
          <span className="example-tag">예시 지도</span>
          {mapPins.map((kind) => (
            <img key={kind} src={markerSource(kind)} alt="" />
          ))}
          <ExampleShop />
        </div>
      </section>
      <section className="intro-pins">
        <div>
          <h2>핀만 봐도 국산 재료를 알 수 있어요</h2>
          <p>
            배추만 국산인 가게, 고춧가루만 국산인 가게, 둘 다 국산인 가게를
            핀으로 구분해요.
          </p>
        </div>
        <ExamplePins />
      </section>
      <section className="intro-feature">
        <div>
          <h2>확인된 재료만, 근거와 함께 보여드려요</h2>
          <p>
            원산지 표시판 사진이나 지정 자료로 확인한 재료만 국내산으로
            표시해요. 언제 확인했는지도 함께 적어요. 정보가 없다고 해서
            수입산이라는 뜻은 아니에요.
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
            <dt>근거</dt>
            <dd>이용자가 제보한 원산지 표시판</dd>
            <dt>확인한 날</dt>
            <dd>2026. 12. 3.</dd>
          </dl>
          <small>예시로 만든 정보예요.</small>
        </div>
      </section>
      <section className="intro-feature is-flipped">
        <div>
          <h2>지도에 없는 가게는 제보해 주세요</h2>
          <p>
            가게 이름을 검색해 고르고 원산지 표시판 사진을 올리면 돼요. 이름과
            주소는 적지 않아도 돼요. 관리자가 확인한 뒤 지도에 올려요.
          </p>
        </div>
        <div className="intro-example" aria-hidden="true">
          <ExampleSearch pin />
        </div>
      </section>
      <section className="intro-closing">
        <h2>우리 동네 국산 김치 가게를 찾아보세요</h2>
        <KakaoStart />
        <Link to="/about/data">정보 확인 기준</Link>
      </section>
    </main>
  );
}
