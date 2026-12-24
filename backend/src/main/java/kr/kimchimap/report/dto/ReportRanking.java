package kr.kimchimap.report.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** since는 집계를 시작한 시각이다. 전체 기간이면 비어 있다. mine은 랭킹에 오를 수 없는 계정이면 비어 있다. */
public record ReportRanking(Period period, Instant since, List<Entry> entries, Mine mine) {
  public enum Period {
    ALL,
    MONTHLY,
    WEEKLY,
    DAILY
  }

  public record Entry(long rank, String nickname, UUID avatarMediaId, long reports, boolean me) {}

  /** rank는 이 기간에 승인된 제보가 없으면 비어 있다. */
  public record Mine(Long rank, long reports) {}
}
