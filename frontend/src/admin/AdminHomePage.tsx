import { Link } from "react-router";
import { modes } from "../ingestion/api";
import { formatDay, formatDayTime } from "../ui/dates";
import { Skeleton } from "../ui/Skeleton";
import { StatusBadge } from "../ui/StatusBadge";
import { AdminPage, AdminState, LoadFailure } from "./AdminPage";
import { Facts } from "./fields";
import { useOverview } from "./overview";

export function AdminHomePage() {
  return (
    <AdminPage title="관리 홈">
      <Home />
    </AdminPage>
  );
}

function Home() {
  const overview = useOverview();
  if (overview.isPending)
    return <Skeleton shape="cards" label="할 일을 불러오고 있어요." />;
  if (overview.isError)
    return (
      <LoadFailure
        title="할 일을 불러오지 못했어요."
        onRetry={() => void overview.refetch()}
      />
    );
  const { reports, informationReports, pendingMatches, latestIngestionJob } =
    overview.data;
  const tasks = [
    {
      to: "/admin/reports",
      title: "검토 대기 제보",
      count: reports?.count ?? 0,
      note: reports?.oldestCreatedAt
        ? `가장 오래 기다린 제보는 ${formatDay(reports.oldestCreatedAt)}에 들어왔어요`
        : "기다리는 제보가 없어요",
    },
    {
      to: "/admin/information-reports",
      title: "검토 대기 오류 신고",
      count: informationReports?.count ?? 0,
      note: informationReports?.oldestCreatedAt
        ? `가장 오래 기다린 신고는 ${formatDay(informationReports.oldestCreatedAt)}에 들어왔어요`
        : "기다리는 신고가 없어요",
    },
    {
      to: "/admin/matches",
      title: "확인할 가게 매칭",
      count: pendingMatches ?? 0,
      note: pendingMatches
        ? "수집한 자료와 기존 가게를 비교해요"
        : "비교할 자료가 없어요",
    },
  ];
  const job = latestIngestionJob;
  return (
    <>
      <p className="admin-lead">
        {tasks.some((task) => task.count)
          ? "지금 처리할 일을 모았어요. 줄을 누르면 그 화면으로 가요."
          : "지금 처리할 일이 없어요. 새 제보나 신고가 들어오면 여기에 보여요."}
      </p>
      <div className="admin-home">
        <section aria-labelledby="admin-tasks">
          <h2 id="admin-tasks">지금 처리할 일</h2>
          <ul className="task-list">
            {tasks.map((task) => (
              <li key={task.to}>
                <Link to={task.to} className={task.count ? "" : "is-idle"}>
                  <span className="task-title">{task.title}</span>
                  <span className="task-note">{task.note}</span>
                  <strong>{task.count ? `${task.count}건` : "없음"}</strong>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="admin-latest-job">
          <h2 id="admin-latest-job">최근 수집 작업</h2>
          {job ? (
            <>
              <div className="admin-card">
                <Facts
                  rows={[
                    ["상태", <StatusBadge code={`job:${job.status}`} />],
                    ["소스", job.sourceName ?? "이름을 확인하지 못했어요"],
                    ["방식", modes[job.mode ?? ""] ?? "미확인"],
                    ["시작", formatDayTime(job.requestedAt)],
                    ["읽은 레코드", `${job.readCount ?? 0}건`],
                    ["격리된 레코드", `${job.quarantinedCount ?? 0}건`],
                  ]}
                />
              </div>
              <p className="admin-note">
                조회 범위 처리 완료는 조회한 범위의 페이지를 다 받았다는
                뜻이에요. 모든 가게가 최신이라는 뜻은 아니에요.
              </p>
              <Link className="admin-link" to="/admin/ingestion">
                수집 관리에서 보기
              </Link>
            </>
          ) : (
            <AdminState
              title="아직 수집 작업이 없어요."
              description="수집 관리에서 수집 실행을 요청하면 여기에 보여요."
            />
          )}
        </section>
      </div>
    </>
  );
}
