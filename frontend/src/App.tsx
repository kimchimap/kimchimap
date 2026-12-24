import { useSyncExternalStore } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";
import { AdminHomePage } from "./admin/AdminHomePage";
import { AdminSide } from "./admin/AdminSide";
import { isAdminPath, wideAdmin } from "./admin/navigation";
import { AuthNavigation } from "./auth/AuthNavigation";
import { AdminLoginPage } from "./auth/AdminLoginPage";
import { AuthCompletePage, LoginPage } from "./auth/LoginPage";
import { MemberGate } from "./auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "./auth/session";
import { useSessionConnection } from "./auth/sessionHooks";
import { DesignationsPage } from "./certification/DesignationsPage";
import { AdminInformationReportsPage } from "./feedback/AdminInformationReportPages";
import {
  MemberInformationReportDetailPage,
  NewInformationReportPage,
} from "./feedback/MemberInformationReportPages";
import { IngestionPage } from "./ingestion/IngestionPage";
import { IntroPage } from "./intro/IntroPage";
import { DataGuidePage } from "./map/DataGuidePage";
import { MapPage } from "./map/MapPage";
import { MatchesPage } from "./matching/MatchesPage";
import { MyPage } from "./mypage/MyPage";
import { OriginAdminPage } from "./origin/OriginAdminPage";
import { ProfileEditPage, SignupPage } from "./profile/ProfilePages";
import { RankingPage } from "./ranking/RankingPage";
import { AdminReportsPage } from "./report/AdminReportPages";
import {
  MemberReportDetailPage,
  NewReportPage,
} from "./report/MemberReportPages";
import {
  RestaurantAdminPage,
  RestaurantFinderPage,
} from "./restaurant/RestaurantAdminPage";
import { RestaurantDetailPage } from "./restaurant/RestaurantDetail";
import brandLogo from "./ui/brand-logo.svg";
import { useMediaQuery } from "./ui/useMediaQuery";

const openDuringSignup = /^\/(signup|about\/data|auth\/complete)$/;

export function App() {
  useSessionConnection();
  const { pathname } = useLocation();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const wide = useMediaQuery(wideAdmin);
  // 넓은 화면의 관리자 화면은 공개 머리글과 바닥글 대신 옆 메뉴를 쓴다.
  const backoffice =
    wide && isAdminPath(pathname) && session.member?.role === "ADMIN";
  // 닉네임을 정하지 않은 회원은 가입을 마칠 때까지 프로필 등록 화면에만 머문다.
  const signingUp =
    session.status === "authenticated" && session.member.registered === false;
  const routes =
    signingUp && !openDuringSignup.test(pathname) ? (
      <Navigate to="/signup" replace />
    ) : (
      <Routes>
        <Route
          path="/"
          element={
            // 첫 화면은 로그인하지 않으면 소개를, 로그인하면 지도를 보여 준다.
            <MemberGate signedOut={<IntroPage />}>
              <MapPage />
            </MemberGate>
          }
        />
        <Route path="/about/data" element={<DataGuidePage />} />
        <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/complete" element={<AuthCompletePage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/rankings" element={<RankingPage />} />
        <Route path="/mypage" element={<MyPage tab="likes" />} />
        <Route path="/mypage/reports" element={<MyPage tab="reports" />} />
        <Route
          path="/mypage/information-reports"
          element={<MyPage tab="information-reports" />}
        />
        <Route path="/mypage/account" element={<MyPage tab="account" />} />
        <Route path="/mypage/profile" element={<ProfileEditPage />} />
        {/* 마이페이지로 합치기 전의 주소로 들어와도 같은 내용을 보여 준다. */}
        <Route path="/likes" element={<Navigate to="/mypage" replace />} />
        <Route
          path="/reports"
          element={<Navigate to="/mypage/reports" replace />}
        />
        <Route
          path="/information-reports"
          element={<Navigate to="/mypage/information-reports" replace />}
        />
        <Route
          path="/account"
          element={<Navigate to="/mypage/account" replace />}
        />
        <Route
          path="/information-reports/new"
          element={<NewInformationReportPage />}
        />
        <Route
          path="/information-reports/:id"
          element={<MemberInformationReportDetailPage />}
        />
        <Route path="/reports/new" element={<NewReportPage />} />
        <Route path="/reports/:id" element={<MemberReportDetailPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<AdminHomePage />} />
        <Route path="/admin/reports/:id?" element={<AdminReportsPage />} />
        <Route
          path="/admin/information-reports/:id?"
          element={<AdminInformationReportsPage />}
        />
        <Route path="/admin/restaurants" element={<RestaurantFinderPage />} />
        <Route
          path="/admin/restaurants/:id"
          element={<RestaurantAdminPage />}
        />
        <Route
          path="/admin/origins/:scopeId?/:ingredientId?"
          element={<OriginAdminPage />}
        />
        <Route path="/admin/designations/:id?" element={<DesignationsPage />} />
        <Route path="/admin/matches/:id?" element={<MatchesPage />} />
        <Route path="/admin/ingestion" element={<IngestionPage />} />
        <Route
          path="/admin/ingestion/jobs/:jobId"
          element={<IngestionPage />}
        />
        <Route
          path="/admin/ingestion/sources/:sourceId/run"
          element={<IngestionPage />}
        />
        <Route
          path="*"
          element={
            <main id="main-content">
              <h1>페이지를 찾을 수 없어요</h1>
              <Link to="/">처음으로 돌아가기</Link>
            </main>
          }
        />
      </Routes>
    );
  return (
    <>
      <a className="skip-link" href="#main-content">
        본문으로 이동
      </a>
      {/* 창 폭이 바뀌어 틀이 달라져도 적던 내용이 남도록 본문은 늘 같은 자리에 둔다. */}
      <div className={backoffice ? "admin-shell" : "public-shell"}>
        {backoffice ? (
          <AdminSide />
        ) : (
          <header>
            <Link to="/" className="brand">
              <img src={brandLogo} alt="국산김치맵" width="121" height="34" />
            </Link>
            <AuthNavigation />
          </header>
        )}
        {routes}
        {!backoffice && pathname !== "/" && (
          <footer>
            이용자 제보로 국산 김치 가게 정보를 나누는 플랫폼이에요.
          </footer>
        )}
      </div>
    </>
  );
}
