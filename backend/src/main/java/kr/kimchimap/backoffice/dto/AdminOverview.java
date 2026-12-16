package kr.kimchimap.backoffice.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.UUID;

public final class AdminOverview {
  private AdminOverview() {}

  @Schema(name = "AdminOverview")
  public record View(
      Queue reports, Queue informationReports, long pendingMatches, LatestJob latestIngestionJob) {}

  @Schema(name = "AdminOverviewQueue")
  public record Queue(long count, Instant oldestCreatedAt) {}

  @Schema(name = "AdminOverviewJob")
  public record LatestJob(
      UUID id,
      String sourceName,
      String mode,
      String status,
      Instant requestedAt,
      long readCount,
      long quarantinedCount) {}
}
