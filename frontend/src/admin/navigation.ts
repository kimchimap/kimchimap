import type { components } from "../api/generated";

export type Overview = components["schemas"]["AdminOverview"];

export const adminLinks: {
  to: string;
  label: string;
  count?: (overview: Overview) => number | undefined;
}[] = [
  { to: "/admin", label: "관리 홈" },
  {
    to: "/admin/reports",
    label: "제보 검수",
    count: (overview) => overview.reports?.count,
  },
  {
    to: "/admin/information-reports",
    label: "오류 신고",
    count: (overview) => overview.informationReports?.count,
  },
  { to: "/admin/restaurants", label: "가게 정보 정정" },
  { to: "/admin/origins", label: "원산지 정정" },
  { to: "/admin/designations", label: "지정 정보" },
  {
    to: "/admin/matches",
    label: "가게 매칭",
    count: (overview) => overview.pendingMatches,
  },
  { to: "/admin/ingestion", label: "수집 관리" },
];

export const wideAdmin = "(min-width: 1024px)";

export function isAdminPath(pathname: string) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function isCurrentAdminLink(pathname: string, to: string) {
  return to === "/admin"
    ? pathname === "/admin"
    : pathname === to || pathname.startsWith(`${to}/`);
}
