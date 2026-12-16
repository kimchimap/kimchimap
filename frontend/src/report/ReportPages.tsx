import { AdminReportDetailPage, AdminReportsPage } from "./AdminReportPages";
import { MemberReportDetailPage, MemberReportsPage } from "./MemberReportPages";

export { NewReportPage } from "./MemberReportPages";

export function ReportsPage({ admin = false }: { admin?: boolean }) {
  return admin ? <AdminReportsPage /> : <MemberReportsPage />;
}

export function ReportDetailPage({ admin = false }: { admin?: boolean }) {
  return admin ? <AdminReportDetailPage /> : <MemberReportDetailPage />;
}
