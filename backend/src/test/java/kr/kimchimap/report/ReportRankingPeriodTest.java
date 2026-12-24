package kr.kimchimap.report;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDate;
import kr.kimchimap.report.dto.ReportRanking.Period;
import kr.kimchimap.report.service.ReportRankingPeriods;
import org.junit.jupiter.api.Test;

class ReportRankingPeriodTest {
  @Test
  void periodsStartAtSeoulMidnightOfTodayMondayAndFirstDay() {
    // 2026-12-25는 금요일이다.
    LocalDate friday = LocalDate.of(2026, 12, 25);
    assertThat(ReportRankingPeriods.since(Period.DAILY, friday))
        .isEqualTo(Instant.parse("2026-12-24T15:00:00Z"));
    assertThat(ReportRankingPeriods.since(Period.WEEKLY, friday))
        .isEqualTo(Instant.parse("2026-12-20T15:00:00Z"));
    assertThat(ReportRankingPeriods.since(Period.MONTHLY, friday))
        .isEqualTo(Instant.parse("2026-11-30T15:00:00Z"));
    assertThat(ReportRankingPeriods.since(Period.ALL, friday)).isEqualTo(Instant.EPOCH);
    // 월요일과 1일에는 그날 0시부터 다시 센다.
    assertThat(ReportRankingPeriods.since(Period.WEEKLY, LocalDate.of(2026, 12, 21)))
        .isEqualTo(Instant.parse("2026-12-20T15:00:00Z"));
    assertThat(ReportRankingPeriods.since(Period.MONTHLY, LocalDate.of(2027, 1, 1)))
        .isEqualTo(Instant.parse("2026-12-31T15:00:00Z"));
    // 주가 달을 넘어가도 월요일 기준은 그대로다.
    assertThat(ReportRankingPeriods.since(Period.WEEKLY, LocalDate.of(2027, 1, 1)))
        .isEqualTo(Instant.parse("2026-12-27T15:00:00Z"));
  }
}
