package kr.kimchimap.report.service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;
import kr.kimchimap.report.dto.ReportRanking;
import kr.kimchimap.report.dto.ReportRanking.Period;
import kr.kimchimap.report.repository.ReportRankingRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReportRankingService {
  private static final int SIZE = 50;
  private final ReportRankingRepository repository;
  private final Clock clock;

  public ReportRankingService(ReportRankingRepository repository, Clock clock) {
    this.repository = repository;
    this.clock = clock;
  }

  // 목록과 내 순위를 같은 시점의 자료로 읽는다.
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public ReportRanking ranking(Period period, UUID member) {
    Instant since =
        ReportRankingPeriods.since(
            period, LocalDate.now(clock.withZone(ReportRankingPeriods.SEOUL)));
    var entries =
        repository.top(since, SIZE).stream()
            .map(
                row ->
                    new ReportRanking.Entry(
                        row.position(),
                        row.nickname(),
                        row.avatarMediaId(),
                        row.reports(),
                        row.memberId().equals(member)))
            .toList();
    var mine =
        !repository.canRank(member)
            ? null
            : repository
                .of(since, member)
                .map(row -> new ReportRanking.Mine(row.position(), row.reports()))
                .orElseGet(() -> new ReportRanking.Mine(null, 0));
    return new ReportRanking(period, period == Period.ALL ? null : since, entries, mine);
  }
}
