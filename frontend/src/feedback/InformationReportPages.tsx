import {
  AdminInformationReportDetailPage,
  AdminInformationReportsPage,
} from "./AdminInformationReportPages";
import {
  MemberInformationReportDetailPage,
  MemberInformationReportsPage,
} from "./MemberInformationReportPages";

export { NewInformationReportPage } from "./MemberInformationReportPages";

export function InformationReportsPage({ admin = false }: { admin?: boolean }) {
  return admin ? (
    <AdminInformationReportsPage />
  ) : (
    <MemberInformationReportsPage />
  );
}

export function InformationReportDetailPage({
  admin = false,
}: {
  admin?: boolean;
}) {
  return admin ? (
    <AdminInformationReportDetailPage />
  ) : (
    <MemberInformationReportDetailPage />
  );
}
