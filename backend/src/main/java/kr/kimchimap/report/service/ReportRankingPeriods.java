package kr.kimchimap.report.service;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import kr.kimchimap.report.dto.ReportRanking.Period;

/** 랭킹 기간이 시작하는 시각. 일간은 오늘 0시, 주간은 이번 주 월요일 0시, 월간은 이번 달 1일 0시(한국 시각)다. */
public final class ReportRankingPeriods {
  public static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  private ReportRankingPeriods() {}

  public static Instant since(Period period, LocalDate today) {
    LocalDate start =
        switch (period) {
          case ALL -> null;
          case MONTHLY -> today.withDayOfMonth(1);
          case WEEKLY -> today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
          case DAILY -> today;
        };
    return start == null ? Instant.EPOCH : start.atStartOfDay(SEOUL).toInstant();
  }
}
