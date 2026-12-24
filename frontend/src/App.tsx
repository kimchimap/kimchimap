import { useSyncExternalStore } from "react";
import { Link, Route, Routes, useLocation } from "react-router";
import { AdminHomePage } from "./admin/AdminHomePage";
import { AdminSide } from "./admin/AdminSide";
import { isAdminPath, wideAdmin } from "./admin/navigation";
import { AccountPage } from "./auth/AccountPage";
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
  MemberInformationReportsPage,
  NewInformationReportPage,
} from "./feedback/MemberInformationReportPages";
import { IngestionPage } from "./ingestion/IngestionPage";
import { IntroPage } from "./intro/IntroPage";
import { LikesPage } from "./like/LikesPage";
import { DataGuidePage } from "./map/DataGuidePage";
import { MapPage } from "./map/MapPage";
import { MatchesPage } from "./matching/MatchesPage";
import { OriginAdminPage } from "./origin/OriginAdminPage";
import { AdminReportsPage } from "./report/AdminReportPages";
import {
  MemberReportDetailPage,
  MemberReportsPage,
  NewReportPage,
} from "./report/MemberReportPages";
import {
  RestaurantAdminPage,
  RestaurantFinderPage,
} from "./restaurant/RestaurantAdminPage";
import { RestaurantDetailPage } from "./restaurant/RestaurantDetail";
import brandLogo from "./ui/brand-logo.svg";
import { useMediaQuery } from "./ui/useMediaQuery";

export function App() {
  useSessionConnection();
  const { pathname } = useLocation();
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const wide = useMediaQuery(wideAdmin);
  // 넓은 화면의 관리자 화면은 공개 머리글과 바닥글 대신 옆 메뉴를 쓴다.
  const backoffice =
    wide && isAdminPath(pathname) && session.member?.role === "ADMIN";
  const routes = (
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
      <Route path="/account" element={<AccountPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/complete" element={<AuthCompletePage />} />
      <Route path="/likes" element={<LikesPage />} />
      <Route
        path="/information-reports/new"
        element={<NewInformationReportPage />}
      />
      <Route
        path="/information-reports"
        element={<MemberInformationReportsPage />}
      />
      <Route
        path="/information-reports/:id"
        element={<MemberInformationReportDetailPage />}
      />
      <Route path="/reports/new" element={<NewReportPage />} />
      <Route path="/reports" element={<MemberReportsPage />} />
      <Route path="/reports/:id" element={<MemberReportDetailPage />} />
      <Route path="/admin/login" element={<AdminLoginPage />} />
      <Route path="/admin" element={<AdminHomePage />} />
      <Route path="/admin/reports/:id?" element={<AdminReportsPage />} />
      <Route
        path="/admin/information-reports/:id?"
        element={<AdminInformationReportsPage />}
      />
      <Route path="/admin/restaurants" element={<RestaurantFinderPage />} />
      <Route path="/admin/restaurants/:id" element={<RestaurantAdminPage />} />
      <Route
        path="/admin/origins/:scopeId?/:ingredientId?"
        element={<OriginAdminPage />}
      />
      <Route path="/admin/designations/:id?" element={<DesignationsPage />} />
      <Route path="/admin/matches/:id?" element={<MatchesPage />} />
      <Route path="/admin/ingestion" element={<IngestionPage />} />
      <Route path="/admin/ingestion/jobs/:jobId" element={<IngestionPage />} />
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
            <span className="preview-label">개발 중</span>
            <AuthNavigation />
          </header>
        )}
        {routes}
        {!backoffice && !(pathname === "/" && session.member) && (
          <footer>
            원산지 정보가 식품의 위생이나 안전성을 인증하는 건 아니에요.
          </footer>
        )}
      </div>
    </>
  );
}
