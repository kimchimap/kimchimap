package kr.kimchimap.report.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record ReportPage(List<Item> items, UUID nextCursor, long totalCount) {
  public record Queue(long count, Instant oldestCreatedAt) {}

  @io.swagger.v3.oas.annotations.media.Schema(name = "ReportListItem")
  public record Item(
      UUID id,
      UUID restaurantId,
      String restaurantName,
      boolean newLocation,
      String state,
      long version,
      Instant createdAt) {}
}
