package kr.kimchimap.media.repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class MediaRepository {
  public record Stored(
      UUID id,
      UUID ownerId,
      UUID storageKey,
      String contentType,
      long sanitizedSize,
      int width,
      int height,
      String state,
      boolean publiclyVisible,
      Instant createdAt,
      String purpose) {}

  private static final String SELECT =
      "SELECT id,owner_id,storage_key,content_type,sanitized_size,width,height,state,publicly_visible,created_at,purpose FROM app.media";

  // 탈퇴 뒤 보존 기간이 지난 소유자는 대기 중인 제출도 더는 사진을 붙잡지 않는다.
  private static final String OWNER_GONE =
      """
      EXISTS(SELECT 1 FROM app.member o JOIN app.member_security_history h ON h.member_id=o.id
        WHERE o.id=m.owner_id AND o.status='WITHDRAWN' AND h.action LIKE 'WITHDRAWN:%' AND h.created_at <= :withdrawn)
      """;

  // 공개 사진과 승인된 제출본의 증빙, 검토·보존 기간 안의 제출에 붙은 사진은 대상이 아니다.
  private static final String PURGEABLE =
      """
      m.state='ATTACHED' AND NOT m.publicly_visible
      AND (EXISTS(SELECT 1 FROM app.report_media x WHERE x.media_id=m.id)
        OR EXISTS(SELECT 1 FROM app.information_report_media x WHERE x.media_id=m.id))
      AND NOT EXISTS(
        SELECT 1 FROM app.report_media x JOIN app.report_revision v ON v.id=x.revision_id
          JOIN app.report r ON r.id=v.report_id
        WHERE x.media_id=m.id AND CASE
          WHEN r.state IN ('PENDING','NEEDS_MORE_INFO') THEN NOT %1$s
          WHEN r.state='APPROVED' AND v.id=r.current_revision_id THEN true
          ELSE r.updated_at > :closed END)
      AND NOT EXISTS(
        SELECT 1 FROM app.information_report_media x JOIN app.information_report f ON f.id=x.report_id
          LEFT JOIN app.information_report_review v ON v.report_id=f.id
        WHERE x.media_id=m.id AND CASE
          WHEN f.state='PENDING' THEN NOT %1$s
          ELSE v.created_at IS NULL OR v.created_at > :closed END)
      """
          .formatted(OWNER_GONE);

  private final JdbcClient jdbc;

  public MediaRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public void insert(
      UUID id,
      UUID owner,
      UUID key,
      String type,
      long originalSize,
      long size,
      int width,
      int height,
      String hash,
      String purpose) {
    jdbc.sql(
            """
        INSERT INTO app.media(id,owner_id,storage_key,content_type,original_size,sanitized_size,width,height,content_hash,purpose)
        VALUES (:id,:owner,:key,:type,:original,:size,:width,:height,:hash,:purpose)
        """)
        .param("id", id)
        .param("owner", owner)
        .param("key", key)
        .param("type", type)
        .param("original", originalSize)
        .param("size", size)
        .param("width", width)
        .param("height", height)
        .param("hash", hash)
        .param("purpose", purpose)
        .update();
  }

  public Optional<Stored> find(UUID id) {
    return jdbc.sql(SELECT + " WHERE id=:id").param("id", id).query(Stored.class).optional();
  }

  public boolean hasPublicRestaurant(UUID id) {
    return jdbc.sql(
            """
        SELECT EXISTS(SELECT 1 FROM app.report_review review
          JOIN app.report report ON report.id=review.report_id
          JOIN app.restaurant restaurant ON restaurant.id=report.restaurant_id
          WHERE :id=ANY(review.public_media_ids) AND review.decision='APPROVED'
            AND restaurant.published AND app.has_domestic_origin(restaurant.id,CURRENT_TIMESTAMP))
        """)
        .param("id", id)
        .query(Boolean.class)
        .single();
  }

  public boolean isActiveProfile(UUID id) {
    return jdbc.sql(
            "SELECT EXISTS(SELECT 1 FROM app.member WHERE profile_media_id=:id AND status='ACTIVE')")
        .param("id", id)
        .query(Boolean.class)
        .single();
  }

  public List<Stored> lockOwned(UUID owner, List<UUID> ids) {
    if (ids.isEmpty()) return List.of();
    return jdbc.sql(SELECT + " WHERE owner_id=:owner AND id IN (:ids) ORDER BY id FOR UPDATE")
        .param("owner", owner)
        .param("ids", ids)
        .query(Stored.class)
        .list();
  }

  public void attach(UUID id) {
    jdbc.sql(
            "UPDATE app.media SET state='ATTACHED' WHERE id=:id AND state IN ('TEMPORARY','ATTACHED')")
        .param("id", id)
        .update();
  }

  public void publish(UUID id, UUID administrator) {
    jdbc.sql(
            "UPDATE app.media SET publicly_visible=true,privacy_reviewed_by=:actor,privacy_reviewed_at=CURRENT_TIMESTAMP WHERE id=:id AND state='ATTACHED'")
        .param("id", id)
        .param("actor", administrator)
        .update();
  }

  public List<UUID> unreferenced(List<UUID> keys) {
    if (keys.isEmpty()) return List.of();
    return jdbc.sql(
            """
        SELECT candidate.storage_key FROM unnest(:keys::uuid[]) AS candidate(storage_key)
        WHERE NOT EXISTS(SELECT 1 FROM app.media m WHERE m.storage_key=candidate.storage_key)
        """)
        .param(
            "keys", "{" + keys.stream().map(UUID::toString).collect(Collectors.joining(",")) + "}")
        .query(UUID.class)
        .list();
  }

  public List<Stored> expiredTemporary(Instant cutoff, int limit) {
    return jdbc.sql(
            SELECT
                + """
         WHERE (state='TEMPORARY' AND created_at < :cutoff) OR state='DELETING'
        ORDER BY created_at LIMIT :limit
        """)
        .param("cutoff", utc(cutoff))
        .param("limit", limit)
        .query(Stored.class)
        .list();
  }

  public boolean markDeleting(UUID id, Instant cutoff) {
    return jdbc.sql(
                "UPDATE app.media SET state='DELETING' WHERE id=:id AND (state='DELETING' OR (state='TEMPORARY' AND created_at < :cutoff))")
            .param("id", id)
            .param("cutoff", utc(cutoff))
            .update()
        == 1;
  }

  public void deleteMarked(UUID id) {
    jdbc.sql("DELETE FROM app.media WHERE id=:id AND state='DELETING'").param("id", id).update();
  }

  public List<Stored> unusedAvatars(int limit) {
    return jdbc.sql(
            SELECT
                + """
         m WHERE m.purpose='AVATAR' AND m.state='ATTACHED'
          AND NOT EXISTS(SELECT 1 FROM app.member o WHERE o.profile_media_id=m.id)
        ORDER BY m.created_at,m.id LIMIT :limit
        """)
        .param("limit", limit)
        .query(Stored.class)
        .list();
  }

  public boolean markUnusedAvatarDeleting(UUID id) {
    return jdbc.sql(
                """
        UPDATE app.media m SET state='DELETING' WHERE m.id=:id AND m.purpose='AVATAR' AND m.state='ATTACHED'
          AND NOT EXISTS(SELECT 1 FROM app.member o WHERE o.profile_media_id=m.id)
        """)
            .param("id", id)
            .update()
        == 1;
  }

  public List<Stored> purging(int limit) {
    return jdbc.sql(SELECT + " WHERE state='PURGING' ORDER BY created_at,id LIMIT :limit")
        .param("limit", limit)
        .query(Stored.class)
        .list();
  }

  public List<Stored> purgeable(Instant closedCutoff, Instant withdrawnCutoff, int limit) {
    return jdbc.sql(SELECT + " m WHERE " + PURGEABLE + " ORDER BY m.created_at,m.id LIMIT :limit")
        .param("closed", utc(closedCutoff))
        .param("withdrawn", utc(withdrawnCutoff))
        .param("limit", limit)
        .query(Stored.class)
        .list();
  }

  public void lock(UUID id) {
    jdbc.sql("SELECT id FROM app.media WHERE id=:id FOR UPDATE")
        .param("id", id)
        .query(UUID.class)
        .optional();
  }

  public boolean markPurging(UUID id, Instant closedCutoff, Instant withdrawnCutoff) {
    return jdbc.sql("UPDATE app.media m SET state='PURGING' WHERE m.id=:id AND " + PURGEABLE)
            .param("id", id)
            .param("closed", utc(closedCutoff))
            .param("withdrawn", utc(withdrawnCutoff))
            .update()
        == 1;
  }

  public void markPurged(UUID id) {
    jdbc.sql(
            "UPDATE app.media SET state='PURGED',purged_at=CURRENT_TIMESTAMP WHERE id=:id AND state='PURGING'")
        .param("id", id)
        .update();
  }

  private static OffsetDateTime utc(Instant instant) {
    return instant.atOffset(ZoneOffset.UTC);
  }
}
