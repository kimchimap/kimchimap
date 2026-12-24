package kr.kimchimap.restaurant.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.restaurant.dto.RegisteredPlaces;
import kr.kimchimap.restaurant.dto.RestaurantDetail.Component;
import kr.kimchimap.restaurant.dto.RestaurantDetail.Designation;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class RestaurantReadRepository {
  public record RestaurantRow(
      UUID id,
      String name,
      String address,
      String businessStatus,
      Double latitude,
      Double longitude,
      String coordinateStatus,
      String phoneDisplay,
      String phoneNumber,
      String phoneSourceName,
      String placeId) {}

  public record ScopeRow(UUID id, String name, String usage, String precision) {}

  public record ClaimRow(
      UUID id,
      UUID scopeId,
      UUID ingredientId,
      String ingredientName,
      String classification,
      String originalExpression,
      String evidenceKind,
      String sourceName,
      String publicReference,
      String publicSummary,
      Instant observedAt,
      String observedPrecision,
      Instant sourceUpdatedAt,
      String sourceUpdatedPrecision,
      Instant collectedAt,
      Instant lastFetchSucceededAt,
      Instant reviewedAt,
      Instant approvedAt,
      Instant validFrom,
      Instant validUntil,
      long revision,
      boolean withdrawn,
      boolean publiclyVisible,
      String reporterNickname) {}

  public record ComponentRow(
      UUID recordId,
      String kind,
      String countryCode,
      String countryName,
      java.math.BigDecimal ratio) {
    public Component toDto() {
      return new Component(kind, countryCode, countryName, ratio);
    }
  }

  private final JdbcClient jdbc;

  public RestaurantReadRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<RestaurantRow> findPublished(UUID id, Instant asOf) {
    return jdbc.sql(
            """
        SELECT r.id, r.name, r.address, r.business_status, public.ST_Y(r.location) AS latitude,
               public.ST_X(r.location) AS longitude, r.coordinate_status,
               CASE WHEN s.republication_allowed THEN r.phone_display END AS phone_display,
               CASE WHEN s.republication_allowed THEN r.phone_number END AS phone_number,
               CASE WHEN s.republication_allowed THEN s.name END AS phone_source_name,
               (SELECT x.external_id FROM app.restaurant_external_id x
                WHERE x.restaurant_id=r.id AND x.source_id='5b7f0c1e-2a4d-4f0e-9c3a-7d1e8b6a4c21'
                ORDER BY x.external_id LIMIT 1) AS place_id
        FROM app.restaurant r LEFT JOIN app.data_source s ON s.id=r.phone_source_id WHERE r.id = :id AND r.published AND app.has_domestic_origin(r.id,:asOf)
        """)
        .param("id", id)
        .param("asOf", asOf.atOffset(java.time.ZoneOffset.UTC))
        .query(RestaurantRow.class)
        .optional();
  }

  /** 공개 상세와 같은 조건으로 보이는 가게만 돌려준다. 장소 ID로 등록한 가게가 없으면 지정 자료로 올라온 가게를 같은 이름과 가까운 위치로 찾는다. */
  public Optional<UUID> findRegisteredPlace(RegisteredPlaces.PlaceCandidate place, Instant asOf) {
    var linked =
        jdbc.sql(
                """
        SELECT r.id FROM app.restaurant_external_id x JOIN app.restaurant r ON r.id=x.restaurant_id
        WHERE x.source_id='5b7f0c1e-2a4d-4f0e-9c3a-7d1e8b6a4c21' AND x.external_id=:place
          AND r.published AND app.has_domestic_origin(r.id,:asOf)
        """)
            .param("place", place.placeId())
            .param("asOf", asOf.atOffset(java.time.ZoneOffset.UTC))
            .query(UUID.class)
            .optional();
    if (linked.isPresent()) return linked;
    return jdbc.sql(
            """
        SELECT r.id FROM app.restaurant r
        WHERE public.ST_DWithin(r.location::public.geography,
                public.ST_SetSRID(public.ST_MakePoint(:longitude,:latitude),4326)::public.geography, 100)
          AND regexp_replace(lower(r.name),'\\s','','g')=regexp_replace(lower(:name),'\\s','','g')
          AND r.published AND app.has_domestic_origin(r.id,:asOf)
        ORDER BY r.id LIMIT 1
        """)
        .param("latitude", place.latitude())
        .param("longitude", place.longitude())
        .param("name", place.name())
        .param("asOf", asOf.atOffset(java.time.ZoneOffset.UTC))
        .query(UUID.class)
        .optional();
  }

  public List<ScopeRow> findScopes(UUID id) {
    return jdbc.sql(
            """
        SELECT id, name, usage, scope_precision AS precision FROM app.serving_scope
        WHERE restaurant_id = :id AND food_kind = 'KIMCHI' ORDER BY id LIMIT 201
        """)
        .param("id", id)
        .query(ScopeRow.class)
        .list();
  }

  public List<ClaimRow> findPublicClaims(UUID id, Instant asOf) {
    return jdbc.sql(
            """
        SELECT r.id, r.scope_id, r.ingredient_id, i.name AS ingredient_name,
               r.classification, r.original_expression, e.kind AS evidence_kind,
               s.name AS source_name, e.public_reference, e.public_summary,
               r.observed_at, r.observed_precision, r.source_updated_at, r.source_updated_precision,
               e.collected_at, e.last_fetch_succeeded_at, r.reviewed_at,
               (SELECT max(rv.created_at) FROM app.report_review rv
                  WHERE s.code='USER_REPORT' AND rv.revision_id::text=e.source_identifier
                    AND rv.decision='APPROVED' AND rv.created_at <= :asOf) AS approved_at,
               r.valid_from, r.valid_until,
               r.revision, EXISTS (SELECT 1 FROM app.origin_withdrawal w WHERE w.record_id = r.id
                 AND w.withdrawn_at <= :asOf) AS withdrawn, (e.publicly_visible AND s.republication_allowed) AS publicly_visible,
               (SELECT m.nickname FROM app.report_revision v JOIN app.report p ON p.id=v.report_id
                  JOIN app.member m ON m.id=p.owner_id
                  WHERE s.code='USER_REPORT' AND v.id::text=e.source_identifier
                    AND m.status='ACTIVE') AS reporter_nickname
        FROM app.origin_record r JOIN app.ingredient i ON i.id = r.ingredient_id
        JOIN app.serving_scope scope ON scope.id=r.scope_id AND scope.food_kind='KIMCHI'
        JOIN app.evidence e ON e.id = r.evidence_id
        JOIN app.data_source s ON s.id = e.source_id
        WHERE r.restaurant_id = :id AND r.review_status = 'APPROVED'
          AND r.reviewed_at <= :asOf
        ORDER BY r.scope_id, r.ingredient_id, r.id LIMIT 2001
        """)
        .param("id", id)
        .param("asOf", asOf.atOffset(java.time.ZoneOffset.UTC))
        .query(ClaimRow.class)
        .list();
  }

  public List<ComponentRow> findComponents(List<UUID> recordIds) {
    if (recordIds.isEmpty()) return List.of();
    return jdbc.sql(
            """
        SELECT c.record_id, c.origin_kind AS kind, c.country_code, n.name AS country_name, c.ratio
        FROM app.origin_component c LEFT JOIN app.country n ON n.code = c.country_code
        WHERE c.record_id IN (:ids) ORDER BY c.record_id, c.component_index
        """)
        .param("ids", recordIds)
        .query(ComponentRow.class)
        .list();
  }

  public List<Designation> findDesignations(UUID id) {
    return jdbc.sql(
            """
        SELECT d.id, d.scheme_name, d.applicable_items, d.criteria_original, s.name AS source_name,
               d.designated_on, d.expires_on, d.cancelled_on
        FROM app.designation d JOIN app.data_source s ON s.id = d.source_id
        WHERE d.restaurant_id = :id AND d.publicly_visible AND s.republication_allowed AND s.designation_allowed
        ORDER BY d.id LIMIT 201
        """)
        .param("id", id)
        .query(Designation.class)
        .list();
  }
}
