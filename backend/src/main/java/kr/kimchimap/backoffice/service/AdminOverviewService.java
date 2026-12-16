package kr.kimchimap.backoffice.service;

import kr.kimchimap.backoffice.dto.AdminOverview;
import kr.kimchimap.feedback.service.InformationReportService;
import kr.kimchimap.ingestion.service.IngestionAdminService;
import kr.kimchimap.ingestion.service.MatchReviewService;
import kr.kimchimap.report.service.ReportService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminOverviewService {
  private final ReportService reports;
  private final InformationReportService informationReports;
  private final MatchReviewService matches;
  private final IngestionAdminService ingestion;

  public AdminOverviewService(
      ReportService reports,
      InformationReportService informationReports,
      MatchReviewService matches,
      IngestionAdminService ingestion) {
    this.reports = reports;
    this.informationReports = informationReports;
    this.matches = matches;
    this.ingestion = ingestion;
  }

  @Transactional(readOnly = true)
  public AdminOverview.View overview() {
    var pendingReports = reports.pendingQueue();
    var pendingInformationReports = informationReports.pendingQueue();
    return new AdminOverview.View(
        new AdminOverview.Queue(pendingReports.count(), pendingReports.oldestCreatedAt()),
        new AdminOverview.Queue(
            pendingInformationReports.count(), pendingInformationReports.oldestCreatedAt()),
        matches.pendingCount(),
        ingestion
            .latest()
            .map(
                latest ->
                    new AdminOverview.LatestJob(
                        latest.job().id(),
                        latest.sourceName(),
                        latest.job().mode(),
                        latest.job().status(),
                        latest.job().requestedAt(),
                        latest.job().readCount(),
                        latest.job().quarantinedCount()))
            .orElse(null));
  }
}
