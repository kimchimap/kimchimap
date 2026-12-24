package kr.kimchimap;

import static org.assertj.core.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import javax.imageio.ImageIO;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.media.service.MediaService;
import kr.kimchimap.member.service.MemberService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

class ReportReviewIntegrationTest extends ApplicationIntegrationSupport {
  @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
  private static final UUID CABBAGE = UUID.fromString("00000000-0000-4000-8000-000000000001");

  @DynamicPropertySource
  static void imageStorage(DynamicPropertyRegistry properties) {
    String root = temporaryMediaRoot("kimchimap-report-test-").toString();
    properties.add("app.media.root", () -> root);
  }

  @Autowired MemberService members;
  @Autowired SessionService sessions;
  @Autowired JwtService jwt;
  @Autowired MediaService media;
  private final JsonMapper json = JsonMapper.builder().build();

  private record User(UUID id, String token) {}

  @Test
  void submissionsAreIdempotentOwnedAndImmutableAfterApproval() throws Exception {
    User owner = user(false), other = user(false), admin = user(true);
    UUID restaurant = restaurant(), image = image(owner);
    var body = submission(restaurant, null, image, "DOMESTIC");
    UUID key = UUID.randomUUID();
    var created = request("POST", "/api/v1/reports", owner, body, key);
    assertThat(created.statusCode()).isEqualTo(201);
    String id = json.readTree(created.body()).path("id").asString();
    for (var view :
        List.of(
            json.readTree(created.body()),
            json.readTree(request("GET", "/api/v1/reports/" + id, owner, null, null).body()),
            json.readTree(
                request("GET", "/api/v1/admin/reports/" + id, admin, null, null).body()))) {
      assertThat(view.path("restaurantName").asString()).isEqualTo("가상 테스트 제보 업소 " + restaurant);
      assertThat(view.path("restaurantAddress").asString()).isEqualTo("테스트 주소");
    }
    assertThat(
            json.readTree(request("POST", "/api/v1/reports", owner, body, key).body())
                .path("id")
                .asString())
        .isEqualTo(id);
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports",
                    owner,
                    submission(restaurant, null, image, "UNKNOWN"),
                    key)
                .statusCode())
        .isEqualTo(409);
    assertThat(request("GET", "/api/v1/reports/" + id, other, null, null).statusCode())
        .isEqualTo(404);
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    other,
                    Map.of("expectedVersion", 0, "submission", body),
                    null)
                .statusCode())
        .isEqualTo(404);
    assertThat(request("GET", "/api/v1/admin/reports", owner, null, null).statusCode())
        .isEqualTo(403);
    var unchecked = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    unchecked.remove("kimchiReviewed");
    assertThat(
            request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, unchecked, null)
                .statusCode())
        .isEqualTo(400);
    unchecked.put("kimchiReviewed", false);
    assertThat(
            request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, unchecked, null)
                .statusCode())
        .isEqualTo(400);
    var approved =
        request(
            "POST",
            "/api/v1/admin/reports/" + id + "/reviews",
            admin,
            review("APPROVED", 0, null, List.of()),
            null);
    assertThat(approved.statusCode()).isEqualTo(200);
    assertThat(json.readTree(approved.body()).path("state").asString()).isEqualTo("APPROVED");
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    owner,
                    Map.of("expectedVersion", 1, "submission", body),
                    null)
                .statusCode())
        .isEqualTo(409);
    var detail = memberGet("/api/v1/restaurants/" + restaurant).body();
    assertThat(detail).contains("SIGNBOARD_OBSERVATION", "DOMESTIC", "이용자 제보");
    // 제보로 올라온 정보에는 제보자 닉네임이 붙고, 다른 출처의 정보에는 붙지 않는다.
    String reporter =
        jdbc.queryForObject("SELECT nickname FROM app.member WHERE id=?", String.class, owner.id());
    var reporters =
        json.readTree(detail).findValues("reporterNickname").stream()
            .map(node -> node.isNull() ? null : node.asString())
            .toList();
    assertThat(reporters)
        .containsOnlyOnce(reporter)
        .filteredOn(java.util.Objects::nonNull)
        .hasSize(1);
    members.changeSecurity(owner.id(), "USER", "WITHDRAWN", "테스트 탈퇴", "test-operator");
    assertThat(memberGet("/api/v1/restaurants/" + restaurant).body())
        .contains("SIGNBOARD_OBSERVATION")
        .doesNotContain(reporter);
    assertThat(get("/api/v1/media/" + image + "/public").statusCode()).isEqualTo(404);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.report WHERE owner_id=?", Integer.class, owner.id()))
        .isEqualTo(1);
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "UPDATE app.report_revision SET body='{}' WHERE report_id=?",
                    UUID.fromString(id)))
        .isInstanceOf(org.springframework.dao.DataAccessException.class);
  }

  @Test
  void rejectsForeignAttachmentsAndMissingConsentDateOrVersion() throws Exception {
    User owner = user(false), other = user(false);
    UUID restaurant = restaurant(), foreign = image(other);
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports",
                    owner,
                    submission(restaurant, null, foreign, "DOMESTIC"),
                    UUID.randomUUID())
                .statusCode())
        .isEqualTo(404);
    var body = new java.util.HashMap<>(submission(restaurant, null, image(owner), "DOMESTIC"));
    body.put("publicationConsent", false);
    assertThat(request("POST", "/api/v1/reports", owner, body, UUID.randomUUID()).statusCode())
        .isEqualTo(400);
    body.put("publicationConsent", true);
    body.put("observedOn", LocalDate.now().plusDays(2).toString());
    assertThat(request("POST", "/api/v1/reports", owner, body, UUID.randomUUID()).statusCode())
        .isEqualTo(400);
    body.put("observedOn", LocalDate.now().toString());
    assertThat(request("POST", "/api/v1/reports", owner, body, null).statusCode()).isEqualTo(400);
    String id = create(owner, body);
    assertThat(
            request("PATCH", "/api/v1/reports/" + id, owner, Map.of("submission", body), null)
                .statusCode())
        .isEqualTo(400);
  }

  @Test
  void moreInformationCreatesNewRevisionAndWithdrawalPreventsReview() throws Exception {
    User owner = user(false), admin = user(true);
    var body = submission(restaurant(), null, image(owner), "UNKNOWN");
    String id = create(owner, body);
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("NEEDS_MORE_INFO", 0, null, List.of()),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    owner,
                    Map.of("expectedVersion", 0, "submission", body),
                    null)
                .statusCode())
        .isEqualTo(409);
    var updated =
        request(
            "PATCH",
            "/api/v1/reports/" + id,
            owner,
            Map.of("expectedVersion", 1, "submission", body),
            null);
    assertThat(updated.statusCode()).isEqualTo(200);
    assertThat(json.readTree(updated.body()).path("state").asString()).isEqualTo("PENDING");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.report_revision WHERE report_id=?",
                Integer.class,
                UUID.fromString(id)))
        .isEqualTo(2);
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports/" + id + "/withdraw",
                    owner,
                    Map.of("expectedVersion", 2, "reason", "테스트 철회"),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("APPROVED", 3, null, List.of()),
                    null)
                .statusCode())
        .isEqualTo(409);
  }

  @Test
  void simultaneousReviewPublishesOnceAndConflictingClaimsRemainDisputed() throws Exception {
    User owner = user(false), admin = user(true), secondAdmin = user(true);
    UUID restaurant = restaurant();
    String id = create(owner, submission(restaurant, null, image(owner), "DOMESTIC"));
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var first =
          executor.submit(
              () -> {
                start.await();
                return request(
                        "POST",
                        "/api/v1/admin/reports/" + id + "/reviews",
                        admin,
                        review("APPROVED", 0, null, List.of()),
                        null)
                    .statusCode();
              });
      var second =
          executor.submit(
              () -> {
                start.await();
                return request(
                        "POST",
                        "/api/v1/admin/reports/" + id + "/reviews",
                        secondAdmin,
                        review("APPROVED", 0, null, List.of()),
                        null)
                    .statusCode();
              });
      start.countDown();
      assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(200, 409);
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.origin_record WHERE restaurant_id=? AND ingredient_id=(SELECT id FROM app.ingredient WHERE code='napa-cabbage')",
                Integer.class,
                restaurant))
        .isEqualTo(1);
    UUID scope =
        jdbc.queryForObject(
            "SELECT id FROM app.serving_scope WHERE restaurant_id=? AND name='테스트 반찬 김치'",
            UUID.class,
            restaurant);
    String conflicting =
        create(owner, submission(restaurant, scope, image(owner), "IMPORTED_SPECIFIED"));
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + conflicting + "/reviews",
                    admin,
                    review("APPROVED", 0, scope, List.of()),
                    null)
                .statusCode())
        .isEqualTo(200);
    var afterConflict = memberGet("/api/v1/restaurants/" + restaurant).body();
    assertThat(afterConflict).doesNotContain("IMPORTED_SPECIFIED");
    assertThat(
            json.readTree(afterConflict)
                .path("scopes")
                .valueStream()
                .filter(item -> item.path("id").asString().equals(scope.toString()))
                .findFirst()
                .orElseThrow()
                .path("origins")
                .isEmpty())
        .isTrue();
    assertThat(
            jdbc.queryForObject(
                "SELECT status FROM app.origin_publication WHERE scope_id=?", String.class, scope))
        .isEqualTo("DISPUTED");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.origin_record WHERE restaurant_id=? AND ingredient_id=(SELECT id FROM app.ingredient WHERE code='napa-cabbage')",
                Integer.class,
                restaurant))
        .isEqualTo(2);
  }

  @Test
  void failedScopeMappingRollsBackImagePublicationAndReview() throws Exception {
    User owner = user(false), admin = user(true);
    UUID image = image(owner);
    UUID restaurant = restaurant();
    String id = create(owner, submission(restaurant, null, image, "DOMESTIC"));
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("APPROVED", 0, UUID.randomUUID(), List.of(image)),
                    null)
                .statusCode())
        .isEqualTo(400);
    assertThat(get("/api/v1/media/" + image + "/public").statusCode()).isEqualTo(404);
    assertThat(
            jdbc.queryForObject(
                "SELECT state FROM app.report WHERE id=?", String.class, UUID.fromString(id)))
        .isEqualTo("PENDING");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.report_review WHERE report_id=?",
                Integer.class,
                UUID.fromString(id)))
        .isZero();
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("APPROVED", 0, null, List.of(image)),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(get("/api/v1/media/" + image + "/public").statusCode()).isEqualTo(200);
    assertThat(get("/api/v1/media/" + image + "?original=true").statusCode()).isEqualTo(401);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.origin_record WHERE restaurant_id=? AND ingredient_id=(SELECT id FROM app.ingredient WHERE code='napa-cabbage')",
                Integer.class,
                restaurant))
        .isEqualTo(1);
    jdbc.update(
        "INSERT INTO app.origin_withdrawal(record_id,reason,actor_reference,withdrawn_at) SELECT id,'테스트 공개 자격 상실','test-admin',CURRENT_TIMESTAMP FROM app.origin_record WHERE restaurant_id=?",
        restaurant);
    assertThat(get("/api/v1/media/" + image + "/public").statusCode()).isEqualTo(404);
    assertThat(request("GET", "/api/v1/media/" + image, owner, null, null).statusCode())
        .isEqualTo(200);
  }

  @Test
  void rejectionDoesNotPublishAndListsAreOwnerScoped() throws Exception {
    User owner = user(false), other = user(false), admin = user(true);
    UUID restaurant = restaurant();
    String id = create(owner, submission(restaurant, null, image(owner), "UNKNOWN"));
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("REJECTED", 0, null, List.of()),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(request("GET", "/api/v1/reports?state=REJECTED", owner, null, null).body())
        .contains(id);
    assertThat(request("GET", "/api/v1/reports", other, null, null).body()).doesNotContain(id);
    assertThat(request("GET", "/api/v1/reports?limit=51", owner, null, null).statusCode())
        .isEqualTo(400);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.origin_record WHERE restaurant_id=? AND ingredient_id=(SELECT id FROM app.ingredient WHERE code='napa-cabbage')",
                Integer.class,
                restaurant))
        .isZero();
  }

  @Test
  void newLocationIsPrivateUntilReviewedAndRegistrationIsAtomic() throws Exception {
    User owner = user(false), admin = user(true);
    String name = "가상 테스트 신규 김치 " + UUID.randomUUID();
    var body = newPlace(owner, name);
    String id = create(owner, body);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isZero();
    assertThat(request("GET", "/api/v1/reports", owner, null, null).body()).contains(name);
    var pending = json.readTree(request("GET", "/api/v1/reports/" + id, owner, null, null).body());
    assertThat(
            pending.path("restaurantId").isMissingNode() || pending.path("restaurantId").isNull())
        .isTrue();
    assertThat(pending.path("restaurantName").asString()).isEqualTo(name);
    assertThat(pending.path("restaurantAddress").asString()).isEqualTo("테스트 서울 주소");
    var decision = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    assertThat(
            request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(400);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isZero();
    decision.put("locationReviewed", true);
    var approved =
        request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, decision, null);
    assertThat(approved.statusCode()).isEqualTo(200);
    assertThat(json.readTree(approved.body()).path("restaurantName").asString()).isEqualTo(name);
    assertThat(json.readTree(approved.body()).path("restaurantAddress").asString())
        .isEqualTo("테스트 서울 주소");
    UUID restaurant =
        jdbc.queryForObject(
            "SELECT restaurant_id FROM app.report WHERE id=?", UUID.class, UUID.fromString(id));
    var detail = memberGet("/api/v1/restaurants/" + restaurant);
    assertThat(detail.statusCode()).isEqualTo(200);
    assertThat(detail.body()).contains(name, "DOMESTIC", "reviewedAt");
    assertThat(
            json.readTree(detail.body())
                .path("scopes")
                .get(0)
                .path("origins")
                .get(0)
                .path("claims")
                .get(0)
                .path("approvedAt")
                .asString())
        .isEqualTo(
            json.readTree(approved.body()).path("reviews").get(0).path("createdAt").asString());
    assertThat(
            jdbc.queryForObject(
                "SELECT public.ST_X(location) FROM app.restaurant WHERE id=?",
                Double.class,
                restaurant))
        .isEqualTo(126.978);
    assertThat(
            jdbc.queryForObject(
                "SELECT public.ST_Y(location) FROM app.restaurant WHERE id=?",
                Double.class,
                restaurant))
        .isEqualTo(37.5665);
    assertThat(
            request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(409);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isEqualTo(1);
    String duplicate = create(owner, newPlace(owner, name));
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + duplicate + "/reviews",
                    admin,
                    decision,
                    null)
                .statusCode())
        .isEqualTo(409);
    assertThat(
            jdbc.queryForObject(
                "SELECT state FROM app.report WHERE id=?",
                String.class,
                UUID.fromString(duplicate)))
        .isEqualTo("PENDING");
  }

  @Test
  void rejectsAmbiguousLocationAndNewRegistrationWithoutDomesticKimchi() throws Exception {
    User owner = user(false), admin = user(true);
    var body = newPlace(owner, "가상 테스트 검증 " + UUID.randomUUID());
    body.put("restaurantId", restaurant());
    assertThat(request("POST", "/api/v1/reports", owner, body, UUID.randomUUID()).statusCode())
        .isEqualTo(400);
    body.remove("restaurantId");
    body.put(
        "newRestaurant",
        Map.of(
            "placeId",
            randomPlace(),
            "name",
            "가상 테스트 잘못된 좌표",
            "address",
            "테스트 주소",
            "latitude",
            126.978,
            "longitude",
            37.5665));
    assertThat(request("POST", "/api/v1/reports", owner, body, UUID.randomUUID()).statusCode())
        .isEqualTo(400);
    body = newPlace(owner, "가상 테스트 미확인 " + UUID.randomUUID());
    body.put("claims", submission(null, null, image(owner), "UNKNOWN").get("claims"));
    String id = create(owner, body);
    var decision = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    decision.put("locationReviewed", true);
    assertThat(
            request("POST", "/api/v1/admin/reports/" + id + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(400);
    assertThat(
            jdbc.queryForObject(
                "SELECT restaurant_id FROM app.report WHERE id=?", UUID.class, UUID.fromString(id)))
        .isNull();
  }

  @Test
  void newRestaurantIsAcceptedOnlyWhenChosenFromPlaceSearch() throws Exception {
    User owner = user(false);
    String name = "가상 테스트 위치만 " + UUID.randomUUID();
    var located =
        Map.of("name", name, "address", "테스트 서울 주소", "latitude", 37.5665, "longitude", 126.978);
    // 지도에서 위치만 고르고 이름과 주소를 적어 보내는 제보는 받지 않는다.
    var body = newPlace(owner, name);
    body.put("newRestaurant", located);
    var refused = request("POST", "/api/v1/reports", owner, body, UUID.randomUUID());
    assertThat(refused.statusCode()).isEqualTo(400);
    assertThat(refused.body()).contains("INVALID_REPORT");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.report_revision WHERE body->'newRestaurant'->>'name'=?",
                Integer.class,
                name))
        .isZero();
    // 검색으로 고른 가게로 접수한 제보를 고칠 때도 장소 ID를 뺄 수 없다.
    String id = create(owner, newPlace(owner, name));
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    owner,
                    Map.of("expectedVersion", 0, "submission", body),
                    null)
                .statusCode())
        .isEqualTo(400);
  }

  @Test
  void pendingNewRestaurantCanBeCorrectedAndWithdrawnWithoutCreatingRestaurant() throws Exception {
    User owner = user(false);
    var body = newPlace(owner, "가상 테스트 수정 전 " + UUID.randomUUID());
    String id = create(owner, body);
    String name = "가상 테스트 수정 후 " + UUID.randomUUID();
    body.put(
        "newRestaurant",
        Map.of(
            "placeId",
            randomPlace(),
            "name",
            name,
            "address",
            "테스트 수정 주소",
            "latitude",
            37.5665,
            "longitude",
            126.978));
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    owner,
                    Map.of("expectedVersion", 0, "submission", body),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(request("GET", "/api/v1/reports", owner, null, null).body()).contains(name);
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports/" + id + "/withdraw",
                    owner,
                    Map.of("expectedVersion", 1, "reason", "테스트 철회"),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isZero();
  }

  @Test
  void concurrentNewReportsForSameRestaurantCreateOnlyOneRestaurant() throws Exception {
    User owner = user(false), admin = user(true);
    String name = "가상 테스트 등록 경합 " + UUID.randomUUID();
    String firstId = create(owner, newPlace(owner, name)),
        secondId = create(owner, newPlace(owner, name));
    var decision = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    decision.put("locationReviewed", true);
    var start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var results =
          List.of(firstId, secondId).stream()
              .map(
                  id ->
                      executor.submit(
                          () -> {
                            start.await();
                            return request(
                                    "POST",
                                    "/api/v1/admin/reports/" + id + "/reviews",
                                    admin,
                                    decision,
                                    null)
                                .statusCode();
                          }))
              .toList();
      start.countDown();
      assertThat(List.of(results.get(0).get(), results.get(1).get()))
          .containsExactlyInAnyOrder(200, 409);
    }
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isEqualTo(1);
  }

  @Test
  void searchedPlaceIsRegisteredOnceAndLaterReportsJoinTheSameRestaurant() throws Exception {
    User owner = user(false), admin = user(true);
    String place = String.valueOf(1_000_000_000L + (long) (Math.random() * 1_000_000_000L));
    String name = "가상 테스트 검색 가게 " + UUID.randomUUID();
    assertThat(registered(place, "다른 이름", 36.1, 128.1)).isEmpty();
    String firstId = create(owner, searchedPlace(owner, name, place, 36.1));
    assertThat(
            json.readTree(request("GET", "/api/v1/reports/" + firstId, owner, null, null).body())
                .path("submission")
                .path("newRestaurant")
                .path("placeId")
                .asString())
        .isEqualTo(place);
    // 승인 전에는 등록된 가게로 알리지 않는다.
    assertThat(registered(place, name, 36.1, 128.1)).isEmpty();
    var decision = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    decision.put("locationReviewed", true);
    assertThat(
            request("POST", "/api/v1/admin/reports/" + firstId + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(200);
    UUID restaurant =
        jdbc.queryForObject(
            "SELECT restaurant_id FROM app.report WHERE id=?",
            UUID.class,
            UUID.fromString(firstId));
    // 이름과 위치가 달라도 장소 ID가 같으면 찾는다.
    assertThat(registered(place, "다른 이름", 33.5, 126.5)).contains(restaurant.toString());
    var detail = json.readTree(memberGet("/api/v1/restaurants/" + restaurant).body());
    assertThat(detail.path("placeUrl").asString())
        .isEqualTo("https://place.map.kakao.com/" + place);
    assertThat(detail.path("contact").path("sourceName").asString()).isEqualTo("카카오 장소 검색");

    // 같은 장소를 다른 이름으로 적은 제보가 승인돼도 가게는 하나다.
    String secondId = create(owner, searchedPlace(owner, name + " 본점", place, 36.1));
    assertThat(
            request("POST", "/api/v1/admin/reports/" + secondId + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            jdbc.queryForObject(
                "SELECT restaurant_id FROM app.report WHERE id=?",
                UUID.class,
                UUID.fromString(secondId)))
        .isEqualTo(restaurant);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name LIKE ?", Integer.class, name + "%"))
        .isEqualTo(1);
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant_external_id WHERE external_id=?",
                Integer.class,
                place))
        .isEqualTo(1);

    // 공개하지 않는 가게는 등록된 가게로 알리지 않고, 그 장소의 새 제보는 확인이 필요하다고 멈춘다.
    jdbc.update("UPDATE app.restaurant SET published=false WHERE id=?", restaurant);
    assertThat(registered(place, name, 36.1, 128.1)).isEmpty();
    String thirdId = create(owner, searchedPlace(owner, name + " 2호점", place, 36.1));
    var blocked =
        request("POST", "/api/v1/admin/reports/" + thirdId + "/reviews", admin, decision, null);
    assertThat(blocked.statusCode()).isEqualTo(409);
    assertThat(blocked.body()).contains("RESTAURANT_MATCH_REQUIRED");
    assertThat(
            jdbc.queryForObject(
                "SELECT state FROM app.report WHERE id=?", String.class, UUID.fromString(thirdId)))
        .isEqualTo("PENDING");
  }

  @Test
  void restaurantWithoutPlaceIdIsFoundAndProtectedBySameNameNearby() throws Exception {
    User owner = user(false), admin = user(true);
    String name = "가상 테스트 지정 가게 " + UUID.randomUUID();
    double latitude = 34.0 + Math.random();
    // 예전에 지도에서 위치만 찍어 접수한 제보에는 장소 ID가 없다. 지금은 그렇게 접수할 수 없으므로
    // 접수할 때와 같은 순서로 저장소에 직접 넣어 예전 제보를 만든다.
    String firstId = locatedOnlyReport(owner, name, latitude);
    var legacy = request("GET", "/api/v1/reports/" + firstId, owner, null, null);
    assertThat(legacy.statusCode()).isEqualTo(200);
    var legacyPlace =
        json.readTree(legacy.body()).path("submission").path("newRestaurant").path("placeId");
    assertThat(legacyPlace.isNull() || legacyPlace.isMissingNode()).isTrue();
    var decision = new java.util.HashMap<>(review("APPROVED", 0, null, List.of()));
    decision.put("locationReviewed", true);
    assertThat(
            request("POST", "/api/v1/admin/reports/" + firstId + "/reviews", admin, decision, null)
                .statusCode())
        .isEqualTo(200);
    UUID restaurant =
        jdbc.queryForObject(
            "SELECT restaurant_id FROM app.report WHERE id=?",
            UUID.class,
            UUID.fromString(firstId));
    // 띄어쓰기만 다른 이름이 50m쯤 떨어진 곳에서 검색되면 같은 가게로 알린다.
    assertThat(registered("77", name.replace(" ", ""), latitude + 0.0004, 128.1))
        .contains(restaurant.toString());
    assertThat(registered("77", name, latitude + 0.01, 128.1)).isEmpty();
    assertThat(registered("77", name + " 2", latitude, 128.1)).isEmpty();

    // 주소 표기가 다른 같은 이름의 가까운 가게를 새로 승인하려 하면 멈춘다.
    String place = String.valueOf(2_000_000_000L + (long) (Math.random() * 1_000_000_000L));
    String secondId = create(owner, searchedPlace(owner, name, place, latitude + 0.0004));
    var blocked =
        request("POST", "/api/v1/admin/reports/" + secondId + "/reviews", admin, decision, null);
    assertThat(blocked.statusCode()).isEqualTo(409);
    assertThat(blocked.body()).contains("RESTAURANT_MATCH_REQUIRED");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM app.restaurant WHERE name=?", Integer.class, name))
        .isEqualTo(1);
  }

  @Test
  void placeLookupAndPlaceIdRejectMalformedInput() throws Exception {
    User owner = user(false);
    var valid = Map.of("placeId", "1", "name", "가게", "latitude", 37.5, "longitude", 127.0);
    assertThat(lookup(Map.of("places", List.of())).statusCode()).isEqualTo(400);
    assertThat(lookup(Map.of("places", java.util.Collections.nCopies(16, valid))).statusCode())
        .isEqualTo(400);
    assertThat(lookup(Map.of("places", java.util.Collections.nCopies(15, valid))).statusCode())
        .isEqualTo(200);
    for (var broken :
        List.of(
            Map.of("placeId", "abc", "name", "가게", "latitude", 37.5, "longitude", 127.0),
            Map.of("placeId", "1", "name", " ", "latitude", 37.5, "longitude", 127.0),
            Map.of("placeId", "1", "name", "가게", "latitude", 127.0, "longitude", 37.5)))
      assertThat(lookup(Map.of("places", List.of(broken))).statusCode()).isEqualTo(400);
    var body = searchedPlace(owner, "가상 테스트 잘못된 장소 " + UUID.randomUUID(), "12a", 36.1);
    assertThat(request("POST", "/api/v1/reports", owner, body, UUID.randomUUID()).statusCode())
        .isEqualTo(400);
  }

  @Test
  void adminOverviewAndListTotalsFollowPendingReports() throws Exception {
    User owner = user(false), admin = user(true);
    assertThat(request("GET", "/api/v1/admin/overview", owner, null, null).statusCode())
        .isEqualTo(403);
    assertThat(get("/api/v1/admin/overview").statusCode()).isEqualTo(401);
    assertThat(request("GET", "/api/v1/admin/overview", admin, null, null).statusCode())
        .isEqualTo(200);
    long before =
        json.readTree(request("GET", "/api/v1/admin/overview", admin, null, null).body())
            .path("reports")
            .path("count")
            .asLong();
    String id = create(owner, submission(restaurant(), null, image(owner), "DOMESTIC"));
    var overview =
        json.readTree(request("GET", "/api/v1/admin/overview", admin, null, null).body());
    assertThat(overview.path("reports").path("count").asLong()).isEqualTo(before + 1);
    var oldest =
        jdbc.queryForObject(
            "SELECT min(created_at) FROM app.report WHERE state='PENDING'",
            java.time.OffsetDateTime.class);
    assertThat(java.time.Instant.parse(overview.path("reports").path("oldestCreatedAt").asString()))
        .isEqualTo(oldest.toInstant());
    var pending =
        json.readTree(
            request("GET", "/api/v1/admin/reports?state=PENDING&limit=1", admin, null, null)
                .body());
    assertThat(pending.path("items").size()).isEqualTo(1);
    assertThat(pending.path("totalCount").asLong()).isEqualTo(before + 1);
    create(owner, newPlace(owner, "가상 테스트 새 위치 가게 " + UUID.randomUUID()));
    var mine = json.readTree(request("GET", "/api/v1/reports", owner, null, null).body());
    assertThat(mine.path("totalCount").asLong()).isEqualTo(2);
    assertThat(mine.path("items").get(0).path("newLocation").asBoolean()).isTrue();
    assertThat(mine.path("items").get(1).path("newLocation").asBoolean()).isFalse();
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    review("REJECTED", 0, null, List.of()),
                    null)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            json.readTree(request("GET", "/api/v1/admin/overview", admin, null, null).body())
                .path("reports")
                .path("count")
                .asLong())
        .isEqualTo(before + 1);
  }

  private java.util.HashMap<String, Object> searchedPlace(
      User owner, String name, String place, double latitude) throws Exception {
    var body = newPlace(owner, name);
    body.put(
        "newRestaurant",
        Map.of(
            "name",
            name,
            "address",
            "테스트 검색 주소",
            "phone",
            "02-123-4567",
            "latitude",
            latitude,
            "longitude",
            128.1,
            "placeId",
            place));
    return body;
  }

  private HttpResponse<String> lookup(Object body) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + "/api/v1/restaurants/places"))
            .header("Content-Type", "application/json")
            .header("Authorization", memberAuthorization())
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private List<String> registered(String place, String name, double latitude, double longitude)
      throws Exception {
    var response =
        lookup(
            Map.of(
                "places",
                List.of(
                    Map.of(
                        "placeId",
                        place,
                        "name",
                        name,
                        "latitude",
                        latitude,
                        "longitude",
                        longitude))));
    assertThat(response.statusCode()).isEqualTo(200);
    var found = new java.util.ArrayList<String>();
    for (var item : json.readTree(response.body()).path("items"))
      found.add(item.path("restaurantId").asString());
    return found;
  }

  private java.util.HashMap<String, Object> newPlace(User owner, String name) throws Exception {
    var body = new java.util.HashMap<>(submission(null, null, image(owner), "DOMESTIC"));
    body.remove("restaurantId");
    body.put(
        "newRestaurant",
        Map.of(
            "placeId",
            randomPlace(),
            "name",
            name,
            "address",
            "테스트 서울 주소",
            "latitude",
            37.5665,
            "longitude",
            126.978));
    return body;
  }

  private String locatedOnlyReport(User owner, String name, double latitude) throws Exception {
    UUID image = image(owner), report = UUID.randomUUID(), revision = UUID.randomUUID();
    var body = new java.util.HashMap<>(submission(null, null, image, "DOMESTIC"));
    body.remove("restaurantId");
    body.put(
        "newRestaurant",
        Map.of("name", name, "address", "테스트 지번 주소", "latitude", latitude, "longitude", 128.1));
    String stored = json.writeValueAsString(body);
    new org.springframework.transaction.support.TransactionTemplate(transactions)
        .executeWithoutResult(
            status -> {
              media.attach(owner.id(), List.of(image));
              jdbc.update(
                  "INSERT INTO app.report(id,owner_id,restaurant_id,current_revision_id,state) VALUES (?,?,NULL,?,'PENDING')",
                  report,
                  owner.id(),
                  revision);
              jdbc.update(
                  "INSERT INTO app.report_revision(id,report_id,body,publication_consent,consent_version) VALUES (?,?,?::jsonb,true,'submission-v1')",
                  revision,
                  report,
                  stored);
              jdbc.update(
                  "INSERT INTO app.report_media(revision_id,media_id) VALUES (?,?)",
                  revision,
                  image);
            });
    return report.toString();
  }

  private static String randomPlace() {
    return String.valueOf(3_000_000_000L + (long) (Math.random() * 1_000_000_000L));
  }

  private User user(boolean admin) {
    var member = join(members, "test-report-" + UUID.randomUUID());
    if (admin)
      members.changeSecurity(member.id(), "ADMIN", "ACTIVE", "테스트 검수자 지정", "test-operator");
    return new User(
        member.id(), jwt.issue(signIn(sessions, members.requireActive(member.id())).session()));
  }

  private UUID restaurant() {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO app.restaurant(id,name,address,business_status,coordinate_status,published) VALUES (?,?,'테스트 주소','OPEN','MISSING',true)",
        id,
        "가상 테스트 제보 업소 " + id);
    DomesticOriginFixture.addKimchi(jdbc, transactions, id);
    return id;
  }

  private UUID image(User user) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), "png", bytes);
    return media.upload(user.id(), bytes.toByteArray(), "image/png", "test-proof.png").id();
  }

  private Map<String, Object> submission(
      UUID restaurant, UUID scope, UUID image, String classification) {
    var body = new java.util.HashMap<String, Object>();
    body.put("restaurantId", restaurant);
    if (scope != null) body.put("scopeId", scope);
    body.put("scopeName", "테스트 반찬 김치");
    body.put("usage", "SIDE_DISH");
    body.put("observedOn", LocalDate.now().toString());
    body.put("mediaIds", List.of(image));
    body.put("publicationConsent", true);
    var components =
        classification.equals("UNKNOWN")
            ? List.of()
            : List.of(
                Map.of(
                    "kind",
                    classification,
                    "countryCode",
                    classification.equals("DOMESTIC") ? "KR" : "CN"));
    body.put(
        "claims",
        List.of(
            Map.of(
                "ingredientId",
                CABBAGE,
                "classification",
                classification,
                "originalExpression",
                "테스트 원산지 표시",
                "components",
                components)));
    return body;
  }

  private Map<String, Object> review(String decision, long version, UUID scope, List<UUID> images) {
    var result = new java.util.HashMap<String, Object>();
    result.put("decision", decision);
    result.put("kimchiReviewed", true);
    result.put("expectedVersion", version);
    result.put("reason", "테스트 표시판 검토");
    result.put("privacyReviewedMediaIds", images);
    if (scope != null) result.put("approvedScopeId", scope);
    return result;
  }

  private String create(User owner, Map<String, Object> body) throws Exception {
    var response = request("POST", "/api/v1/reports", owner, body, UUID.randomUUID());
    assertThat(response.statusCode()).isEqualTo(201);
    return json.readTree(response.body()).path("id").asString();
  }

  private HttpResponse<String> request(String method, String path, User user, Object body, UUID key)
      throws Exception {
    var request =
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", "Bearer " + user.token());
    if (key != null) request.header("Idempotency-Key", key.toString());
    if (body != null) request.header("Content-Type", "application/json");
    return client.send(
        request
            .method(
                method,
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }
}
