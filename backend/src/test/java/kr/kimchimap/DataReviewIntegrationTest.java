package kr.kimchimap;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.ingestion.client.SourceAdapters;
import kr.kimchimap.ingestion.dto.SourceRestaurant;
import kr.kimchimap.ingestion.repository.IngestionJobRepository;
import kr.kimchimap.ingestion.service.IngestionJobService;
import kr.kimchimap.ingestion.service.IngestionWorker;
import kr.kimchimap.ingestion.service.OriginCollectionPolicy;
import kr.kimchimap.member.service.MemberService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import tools.jackson.databind.json.JsonMapper;

class DataReviewIntegrationTest extends ApplicationIntegrationSupport {
  @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
  @MockitoBean OriginCollectionPolicy collectionPolicy;

  @BeforeEach
  void allowSyntheticPipelineContract() {
    // 실서비스의 수집 차단은 DomesticPublicationIntegrationTest에서 실제 정책으로 검증한다.
    when(collectionPolicy.supportsDomesticQualification()).thenReturn(true);
  }

  @Autowired MemberService members;
  @Autowired SessionService sessions;
  @Autowired JwtService jwt;
  @Autowired IngestionJobService jobs;
  @Autowired IngestionWorker worker;
  @MockitoBean SourceAdapters source;
  private final JsonMapper json = JsonMapper.builder().build();
  private static final UUID PUBLIC_SOURCE = IngestionJobRepository.PUBLIC_DATA_SOURCE;

  @BeforeEach
  void isolateJobs() {
    jdbc.update(
        "UPDATE app.ingestion_job SET status='CANCELLED',lease_owner=NULL,lease_until=NULL WHERE status NOT IN ('SUCCEEDED','CANCELLED')");
  }

  @Test
  void designationNeedsSpecificPermissionAndPreservesCriteriaHistoryWithoutOrigins()
      throws Exception {
    String admin = token(true), user = token(false);
    UUID restaurant = restaurant("가상 테스트 지정 업소 " + UUID.randomUUID(), "테스트 주소");
    UUID permitted = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO app.data_source(id,code,name,collection_allowed,republication_allowed,designation_allowed) VALUES (?,?,?,true,true,true)",
        permitted,
        "test-designation-" + permitted,
        "테스트 지정 제공기관");
    DomesticOriginFixture.addKimchi(jdbc, transactions, restaurant);
    var body = designation(restaurant, permitted);
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/designations",
                    user,
                    Map.of("designation", body, "reason", "테스트 사유"))
                .statusCode())
        .isEqualTo(403);
    var forbidden = new HashMap<>(body);
    forbidden.put("sourceId", PUBLIC_SOURCE);
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/designations",
                    admin,
                    Map.of("designation", forbidden, "reason", "테스트 사유"))
                .statusCode())
        .isEqualTo(409);
    var created =
        request(
            "POST",
            "/api/v1/admin/designations",
            admin,
            Map.of("designation", body, "reason", "테스트 최초 확인"));
    assertThat(created.statusCode()).isEqualTo(201);
    String id = json.readTree(created.body()).path("id").asString();
    assertThat(memberGet("/api/v1/restaurants/" + restaurant).body())
        .contains("테스트 지정 제도", "반찬 김치에만 적용");
    var changed = new HashMap<>(body);
    changed.put("cancelledOn", "2026-09-01");
    var updated =
        request(
            "PUT",
            "/api/v1/admin/designations/" + id,
            admin,
            Map.of("expectedVersion", 0, "designation", changed, "reason", "테스트 지정 취소 확인"));
    assertThat(updated.statusCode()).isEqualTo(200);
    assertThat(updated.body()).contains("테스트 최초 확인", "테스트 지정 취소 확인");
    assertThat(
            request(
                    "PUT",
                    "/api/v1/admin/designations/" + id,
                    admin,
                    Map.of("expectedVersion", 0, "designation", changed, "reason", "테스트 충돌"))
                .statusCode())
        .isEqualTo(409);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.origin_record WHERE restaurant_id=?",
                Integer.class,
                restaurant))
        .isEqualTo(1);
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "DELETE FROM app.designation_revision WHERE designation_id=?",
                    UUID.fromString(id)))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
    jdbc.update("UPDATE app.data_source SET designation_allowed=false WHERE id=?", permitted);
    assertThat(memberGet("/api/v1/restaurants/" + restaurant).body()).doesNotContain("테스트 지정 제도");
  }

  @Test
  void concurrentMatchingUsesObservedSourceAndPreservesFetchDate() throws Exception {
    String admin = token(true), other = token(true), user = token(false);
    var fixture = match();
    String path = "/api/v1/admin/matches/" + fixture.id() + "/reviews";
    var body =
        Map.of(
            "expectedVersion",
            0,
            "decision",
            "MATCHED",
            "restaurantId",
            fixture.target(),
            "reason",
            "테스트 주소와 지점 대조");
    assertThat(request("POST", path, user, body).statusCode()).isEqualTo(403);
    var observed =
        jdbc.queryForObject(
            "SELECT observed_at FROM app.restaurant_match_review WHERE id=?",
            java.sql.Timestamp.class,
            fixture.id());
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var one =
          executor.submit(
              () -> {
                start.await();
                return request("POST", path, admin, body).statusCode();
              });
      var two =
          executor.submit(
              () -> {
                start.await();
                return request("POST", path, other, body).statusCode();
              });
      start.countDown();
      assertThat(List.of(one.get(), two.get())).containsExactlyInAnyOrder(200, 409);
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT restaurant_id FROM app.restaurant_external_id WHERE source_id=? AND external_id=?",
                UUID.class,
                PUBLIC_SOURCE,
                fixture.external()))
        .isEqualTo(fixture.target());
    assertThat(
            jdbc.queryForObject(
                "SELECT last_fetch_succeeded_at FROM app.restaurant_source_record WHERE source_id=? AND external_id=?",
                java.sql.Timestamp.class,
                PUBLIC_SOURCE,
                fixture.external()))
        .isEqualTo(observed);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant_match_audit WHERE external_id=?",
                Integer.class,
                fixture.external()))
        .isEqualTo(1);
    assertThat(jobs.get(fixture.job()).quarantinedCount()).isEqualTo(1);
  }

  @Test
  void conflictingStableIdentifierRequiresDistinctRestaurantAndMissingObservationIsBlocked()
      throws Exception {
    String admin = token(true);
    var fixture = match();
    jdbc.update(
        "INSERT INTO app.restaurant_external_id(source_id,external_id,restaurant_id) VALUES (?,?,?)",
        PUBLIC_SOURCE,
        "test-existing-" + UUID.randomUUID(),
        fixture.target());
    String path = "/api/v1/admin/matches/" + fixture.id() + "/reviews";
    assertThat(
            request(
                    "POST",
                    path,
                    admin,
                    Map.of(
                        "expectedVersion",
                        0,
                        "decision",
                        "MATCHED",
                        "restaurantId",
                        fixture.target(),
                        "reason",
                        "테스트 충돌 확인"))
                .statusCode())
        .isEqualTo(409);
    var result =
        request(
            "POST",
            path,
            admin,
            Map.of("expectedVersion", 0, "decision", "DISTINCT", "reason", "테스트 별도 지점 확인"));
    assertThat(result.statusCode()).isEqualTo(200);
    assertThat(
            jdbc.queryForObject(
                "SELECT restaurant_id FROM app.restaurant_external_id WHERE source_id=? AND external_id=?",
                UUID.class,
                PUBLIC_SOURCE,
                fixture.external()))
        .isNotEqualTo(fixture.target());
    assertThat(
            request("GET", "/api/v1/admin/matches/" + UUID.randomUUID(), admin, null).statusCode())
        .isEqualTo(404);
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "DELETE FROM app.restaurant_match_audit WHERE external_id=?",
                    fixture.external()))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
  }

  @Test
  void legacyObservationWithoutDeclaredCoordinateSystemCannotBeApplied() throws Exception {
    var fixture = match();
    jdbc.update(
        "UPDATE app.restaurant_match_review SET observation=observation-'originalSrid' WHERE id=?",
        fixture.id());
    var response =
        request(
            "POST",
            "/api/v1/admin/matches/" + fixture.id() + "/reviews",
            token(true),
            Map.of("expectedVersion", 0, "decision", "DISTINCT", "reason", "테스트 과거 좌표계 확인"));
    assertThat(response.statusCode()).isEqualTo(409);
    assertThat(response.body()).contains("SOURCE_COORDINATE_SYSTEM_REQUIRED");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant_match_audit WHERE external_id=?",
                Integer.class,
                fixture.external()))
        .isZero();
  }

  @Test
  void differentExternalIdsCannotConcurrentlyAttachToSameSourceAndRestaurant() throws Exception {
    String admin = token(true);
    var first = match();
    String name =
        jdbc.queryForObject(
            "SELECT name FROM app.restaurant WHERE id=?", String.class, first.target());
    String address =
        jdbc.queryForObject(
            "SELECT address FROM app.restaurant WHERE id=?", String.class, first.target());
    var second = match(first.target(), name, address);
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var results =
          List.of(first, second).stream()
              .map(
                  fixture ->
                      executor.submit(
                          () -> {
                            start.await();
                            return request(
                                    "POST",
                                    "/api/v1/admin/matches/" + fixture.id() + "/reviews",
                                    admin,
                                    Map.of(
                                        "expectedVersion",
                                        0,
                                        "decision",
                                        "MATCHED",
                                        "restaurantId",
                                        fixture.target(),
                                        "reason",
                                        "테스트 지점 동시 대조"))
                                .statusCode();
                          }))
              .toList();
      start.countDown();
      assertThat(List.of(results.get(0).get(), results.get(1).get()))
          .containsExactlyInAnyOrder(200, 409);
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant_external_id WHERE source_id=? AND restaurant_id=?",
                Integer.class,
                PUBLIC_SOURCE,
                first.target()))
        .isEqualTo(1);
  }

  @Test
  void adminOverviewCountsPendingMatchesAndShowsLatestJob() throws Exception {
    String admin = token(true);
    long before =
        json.readTree(request("GET", "/api/v1/admin/overview", admin, null).body())
            .path("pendingMatches")
            .asLong();
    var fixture = match();
    var overview = json.readTree(request("GET", "/api/v1/admin/overview", admin, null).body());
    assertThat(overview.path("pendingMatches").asLong()).isEqualTo(before + 1);
    var latest = overview.path("latestIngestionJob");
    assertThat(latest.path("id").asString()).isEqualTo(fixture.job().toString());
    assertThat(latest.path("status").asString()).isEqualTo("SUCCEEDED");
    assertThat(latest.path("mode").asString()).isEqualTo("INCREMENTAL");
    assertThat(latest.path("sourceName").asString())
        .isEqualTo(
            jdbc.queryForObject(
                "SELECT name FROM app.data_source WHERE id=?", String.class, PUBLIC_SOURCE));
    assertThat(latest.path("readCount").asLong()).isEqualTo(1);
    assertThat(overview.toString()).doesNotContain("leaseOwner", "fencingToken");
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/matches/" + fixture.id() + "/reviews",
                    admin,
                    Map.of("expectedVersion", 0, "decision", "DISTINCT", "reason", "테스트 별도 가게"))
                .statusCode())
        .isEqualTo(200);
    assertThat(
            json.readTree(request("GET", "/api/v1/admin/overview", admin, null).body())
                .path("pendingMatches")
                .asLong())
        .isEqualTo(before);
  }

  @Test
  void adminRestaurantSearchFindsClosedAndHiddenShopsAndTreatsWildcardsAsText() throws Exception {
    String admin = token(true), user = token(false);
    String mark = UUID.randomUUID().toString().substring(0, 8);
    UUID open = restaurant("가상 찾기 " + mark + " 100%_국밥", "테스트 주소 1");
    UUID closed = restaurant("가상 찾기 " + mark + " 폐업집", "테스트 주소 2");
    UUID hidden = restaurant("가상 찾기 " + mark + " 비공개집", "테스트 주소 3");
    UUID plain = restaurant("가상 찾기 " + mark + " 100점 국밥", "테스트 주소 4");
    jdbc.update(
        "UPDATE app.restaurant SET business_status='CLOSED',published=false WHERE id=?", closed);
    jdbc.update("UPDATE app.restaurant SET published=false WHERE id=?", hidden);
    String path = "/api/v1/admin/restaurants?name=";
    assertThat(request("GET", path + encode(mark), user, null).statusCode()).isEqualTo(403);
    assertThat(get(path + encode(mark)).statusCode()).isEqualTo(401);
    assertThat(request("GET", path + encode(mark), admin, null).statusCode()).isEqualTo(200);
    var found = json.readTree(request("GET", path + encode(" " + mark + " "), admin, null).body());
    assertThat(found.path("truncated").asBoolean()).isFalse();
    assertThat(found.path("items").size()).isEqualTo(4);
    assertThat(found.toString())
        .contains(open.toString(), closed.toString(), hidden.toString(), plain.toString());
    var closedItem =
        java.util.stream.StreamSupport.stream(found.path("items").spliterator(), false)
            .filter(item -> item.path("id").asString().equals(closed.toString()))
            .findFirst()
            .orElseThrow();
    assertThat(closedItem.path("businessStatus").asString()).isEqualTo("CLOSED");
    assertThat(closedItem.path("address").asString()).isEqualTo("테스트 주소 2");
    assertThat(closedItem.has("phone")).isFalse();
    var literal = json.readTree(request("GET", path + encode(mark + " 100%_"), admin, null).body());
    assertThat(literal.path("items").size()).isEqualTo(1);
    assertThat(literal.path("items").get(0).path("id").asString()).isEqualTo(open.toString());
    assertThat(
            json.readTree(request("GET", path + encode(mark.toUpperCase()), admin, null).body())
                .path("items")
                .size())
        .isEqualTo(4);
    assertThat(request("GET", path + encode("가"), admin, null).statusCode()).isEqualTo(400);
    assertThat(request("GET", path + encode(" % "), admin, null).statusCode()).isEqualTo(400);
    assertThat(request("GET", "/api/v1/admin/restaurants", admin, null).statusCode())
        .isEqualTo(400);
    for (int index = 0; index < 18; index++)
      restaurant("가상 찾기 " + mark + " 많은집 " + index, "테스트 주소");
    var many = json.readTree(request("GET", path + encode(mark), admin, null).body());
    assertThat(many.path("items").size()).isEqualTo(20);
    assertThat(many.path("truncated").asBoolean()).isTrue();
  }

  private static String encode(String value) {
    return java.net.URLEncoder.encode(value, java.nio.charset.StandardCharsets.UTF_8);
  }

  private record Fixture(UUID id, UUID target, UUID job, String external) {}

  private Fixture match() {
    String suffix = UUID.randomUUID().toString(),
        name = "가상 테스트 매칭 업소 " + suffix,
        address = "테스트 비교 주소 " + suffix;
    UUID target = restaurant(name, address);
    return match(target, name, address);
  }

  private Fixture match(UUID target, String name, String address) {
    String suffix = UUID.randomUUID().toString();
    var row =
        new SourceRestaurant(
            Map.of(
                "coordinateSrid",
                "5174",
                "externalId",
                suffix,
                "name",
                name,
                "address",
                address,
                "businessStatus",
                "OPEN",
                "sourceUpdatedAt",
                "2026-08-31T15:00:00Z"));
    when(source.fetch(any(), anyInt(), anyInt(), any(), any()))
        .thenReturn(new kr.kimchimap.ingestion.client.SourceAdapter.Page(1, 1, 1, List.of(row)));
    UUID job = jobs.request("INCREMENTAL", 1, 1);
    assertThat(worker.processOne(job)).isTrue();
    assertThat(jobs.get(job).status()).isEqualTo("SUCCEEDED");
    String external = suffix;
    UUID id =
        jdbc.queryForObject(
            "SELECT id FROM app.restaurant_match_review WHERE source_id=? AND external_id=?",
            UUID.class,
            PUBLIC_SOURCE,
            external);
    return new Fixture(id, target, job, external);
  }

  private Map<String, Object> designation(UUID restaurant, UUID sourceId) {
    return Map.of(
        "restaurantId",
        restaurant,
        "sourceId",
        sourceId,
        "externalId",
        "test-designation-" + UUID.randomUUID(),
        "schemeName",
        "테스트 지정 제도",
        "applicableItems",
        "반찬 김치에만 적용",
        "criteriaOriginal",
        "테스트 제도의 실제 기준 원문",
        "designatedOn",
        "2026-01-01",
        "publiclyVisible",
        true);
  }

  private UUID restaurant(String name, String address) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO app.restaurant(id,name,address,business_status,coordinate_status,published) VALUES (?,?,?,'OPEN','MISSING',true)",
        id,
        name,
        address);
    return id;
  }

  private String token(boolean admin) {
    var member = members.loginWithVerifiedKakaoSubject("test-data-review-" + UUID.randomUUID());
    if (admin) members.changeSecurity(member.id(), "ADMIN", "ACTIVE", "테스트 관리자", "test-fixture");
    return jwt.issue(signIn(sessions, members.requireActive(member.id())).session());
  }

  private HttpResponse<String> request(String method, String path, String token, Object body)
      throws Exception {
    var builder =
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", "Bearer " + token);
    if (body != null) builder.header("Content-Type", "application/json");
    return client.send(
        builder
            .method(
                method,
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }
}
