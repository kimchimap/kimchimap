import { AccountPage } from "./auth/AccountPage";
import { RestaurantAdminPage } from "./restaurant/RestaurantAdminPage";
import {
  NewInformationReportPage,
  InformationReportsPage,
  InformationReportDetailPage,
} from "./feedback/InformationReportPages";
import { MapPage } from "./map/MapPage";
import { DataGuidePage } from "./map/DataGuidePage";
import { RestaurantDetailPage } from "./restaurant/RestaurantDetail";
import brandLogo from "./ui/brand-logo.svg";
import { Link, Route, Routes, useLocation } from "react-router";
import { AuthNavigation } from "./auth/AuthNavigation";
import { AuthCompletePage, LoginPage } from "./auth/LoginPage";
import { LikesPage } from "./like/LikesPage";
import { PhotoUploadPage } from "./media/PhotoUploadPage";

import {
  NewReportPage,
  ReportsPage,
  ReportDetailPage,
} from "./report/ReportPages";

import { IngestionPage } from "./ingestion/IngestionPage";

import { OriginAdminPage } from "./origin/OriginAdminPage";

import { DesignationsPage } from "./certification/DesignationsPage";
import { MatchesPage } from "./matching/MatchesPage";

export function App() {
  const onMap = useLocation().pathname === "/";
  return (
    <>
      <a className="skip-link" href="#main-content">
        본문으로 이동
      </a>
      <header>
        <Link to="/" className="brand">
          <img src={brandLogo} alt="국산김치맵" width="121" height="34" />
        </Link>
        <span className="preview-label">개발 중</span>
        <Link to="/likes" className="header-link">
          좋아요
        </Link>
        <AuthNavigation />
      </header>
      <Routes>
        <Route path="/" element={<MapPage />} />
        <Route path="/about/data" element={<DataGuidePage />} />
        <Route path="/restaurants/:id" element={<RestaurantDetailPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/complete" element={<AuthCompletePage />} />
        <Route path="/likes" element={<LikesPage />} />
        <Route path="/media/new" element={<PhotoUploadPage />} />
        <Route path="/admin/designations" element={<DesignationsPage />} />
        <Route path="/admin/matches" element={<MatchesPage />} />
        <Route
          path="/admin/restaurants/:id"
          element={<RestaurantAdminPage />}
        />
        <Route path="/admin/origins" element={<OriginAdminPage />} />
        <Route path="/admin/ingestion" element={<IngestionPage />} />
        <Route
          path="/information-reports/new"
          element={<NewInformationReportPage />}
        />
        <Route
          path="/information-reports"
          element={<InformationReportsPage />}
        />
        <Route
          path="/information-reports/:id"
          element={<InformationReportDetailPage />}
        />
        <Route
          path="/admin/information-reports"
          element={<InformationReportsPage admin />}
        />
        <Route
          path="/admin/information-reports/:id"
          element={<InformationReportDetailPage admin />}
        />
        <Route path="/reports/new" element={<NewReportPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/:id" element={<ReportDetailPage />} />
        <Route path="/admin/reports" element={<ReportsPage admin />} />
        <Route path="/admin/reports/:id" element={<ReportDetailPage admin />} />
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
      {!onMap && (
        <footer>
          원산지 정보가 식품의 위생이나 안전성을 인증하는 건 아니에요.
        </footer>
      )}
    </>
  );
}
