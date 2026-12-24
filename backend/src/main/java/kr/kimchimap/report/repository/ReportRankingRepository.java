package kr.kimchimap.report.repository;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ReportRankingRepository {
  public record Row(
      UUID memberId, long position, String nickname, UUID avatarMediaId, long reports) {}

  // 지금 승인 상태인 제보만 세고, 기간은 마지막 승인 시각으로 나눈다. 탈퇴·정지 회원과 닉네임 없는 계정은 빠진다.
  private static final String RANKED =
      """
      WITH approved AS (
        SELECT r.id, r.owner_id, max(v.created_at) AS approved_at
        FROM app.report r JOIN app.report_review v ON v.report_id=r.id AND v.decision='APPROVED'
        WHERE r.state='APPROVED' GROUP BY r.id, r.owner_id
      ), counted AS (
        SELECT a.owner_id, count(*) AS reports, max(a.approved_at) AS latest
        FROM approved a JOIN app.member m ON m.id=a.owner_id
        WHERE a.approved_at >= :since AND m.status='ACTIVE' AND m.nickname IS NOT NULL
        GROUP BY a.owner_id
      ), ranked AS (
        SELECT c.owner_id, c.reports, c.latest, rank() OVER (ORDER BY c.reports DESC) AS position
        FROM counted c
      )
      SELECT k.owner_id AS member_id, k.position, m.nickname, m.profile_media_id AS avatar_media_id, k.reports
      FROM ranked k JOIN app.member m ON m.id=k.owner_id
      """;

  private final JdbcClient jdbc;

  public ReportRankingRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** 건수가 같으면 순위가 같고, 그 안에서는 먼저 그 건수에 닿은 사람을 위에 둔다. */
  public List<Row> top(Instant since, int limit) {
    return jdbc.sql(RANKED + " ORDER BY k.position, k.latest, m.nickname LIMIT :limit")
        .param("since", since.atOffset(ZoneOffset.UTC))
        .param("limit", limit)
        .query(Row.class)
        .list();
  }

  public Optional<Row> of(Instant since, UUID member) {
    return jdbc.sql(RANKED + " WHERE k.owner_id=:member")
        .param("since", since.atOffset(ZoneOffset.UTC))
        .param("member", member)
        .query(Row.class)
        .optional();
  }

  public boolean canRank(UUID member) {
    return jdbc.sql(
            "SELECT EXISTS(SELECT 1 FROM app.member WHERE id=:member AND status='ACTIVE' AND nickname IS NOT NULL)")
        .param("member", member)
        .query(Boolean.class)
        .single();
  }
}
