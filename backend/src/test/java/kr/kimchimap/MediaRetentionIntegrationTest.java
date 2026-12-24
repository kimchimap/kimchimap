package kr.kimchimap;

import static org.assertj.core.api.Assertions.*;
import static org.awaitility.Awaitility.await;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import kr.kimchimap.auth.repository.OAuthRequestRepository;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.media.service.MediaCleanup;
import kr.kimchimap.media.service.MediaService;
import kr.kimchimap.media.service.MediaStorage;
import kr.kimchimap.member.service.MemberService;
import kr.kimchimap.report.service.ReportService;
import kr.kimchimap.search.service.SearchRateLimiter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

class MediaRetentionIntegrationTest extends ApplicationIntegrationSupport {
  private static final UUID CABBAGE = UUID.fromString("00000000-0000-4000-8000-000000000001");
  private static final String OLD = "CURRENT_TIMESTAMP-interval '31 days'";
  private static final Path MEDIA_ROOT = temporaryMediaRoot("kimchimap-retention-test-");

  @DynamicPropertySource
  static void retention(DynamicPropertyRegistry properties) {
    properties.add("app.media.root", MEDIA_ROOT::toString);
    properties.add("app.media.cleanup.batch-size", () -> "2");
  }

  @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
  @Autowired MemberService members;
  @Autowired SessionService sessions;
  @Autowired JwtService jwt;
  @Autowired MediaService media;
  @Autowired MediaCleanup cleanup;
  @Autowired MediaStorage storage;
  @Autowired ReportService reports;
  @Autowired OAuthRequestRepository oauthRequests;
  @Autowired SearchRateLimiter searchLimiter;
  private final JsonMapper json = JsonMapper.builder().build();

  private record User(UUID id, String token) {}

  @Test
  void closedReportPhotosArePurgedOnlyAfterRetentionAndHistoryIsPreserved() throws Exception {
    User owner = user(false), other = user(false), admin = user(true);
    UUID restaurant = restaurant();
    UUID rejectedOld = image(owner), withdrawnOld = image(owner), rejectedRecent = image(owner);
    UUID pendingOld = image(owner), awaitingOld = image(owner), shared = image(owner);

    String rejected = report(owner, restaurant, rejectedOld);
    review(admin, rejected, "REJECTED", 0, List.of());
    String withdrawn = report(owner, restaurant, withdrawnOld);
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports/" + withdrawn + "/withdraw",
                    owner,
                    Map.of("expectedVersion", 0, "reason", "테스트 철회"),
                    null)
                .statusCode())
        .isEqualTo(200);
    String recent = report(owner, restaurant, rejectedRecent);
    review(admin, recent, "REJECTED", 0, List.of());
    String pending = report(owner, restaurant, pendingOld);
    String awaiting = report(owner, restaurant, awaitingOld);
    review(admin, awaiting, "NEEDS_MORE_INFO", 0, List.of());
    String sharedRejected = report(owner, restaurant, shared);
    review(admin, sharedRejected, "REJECTED", 0, List.of());
    report(owner, restaurant, shared);
    for (String id : List.of(rejected, withdrawn, pending, awaiting, sharedRejected)) age(id);

    cleanAll();

    for (UUID purged : List.of(rejectedOld, withdrawnOld)) {
      assertPurged(purged);
      assertThat(request("GET", "/api/v1/media/" + purged, owner, null, null).statusCode())
          .isEqualTo(410);
      assertThat(
              request("GET", "/api/v1/media/" + purged + "?original=true", admin, null, null)
                  .body())
          .contains("MEDIA_RETENTION_EXPIRED");
      assertThat(request("GET", "/api/v1/media/" + purged, other, null, null).statusCode())
          .isEqualTo(404);
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM app.report_media WHERE media_id=?", Integer.class, purged))
          .isEqualTo(1);
    }
    var detail = request("GET", "/api/v1/reports/" + rejected, owner, null, null);
    assertThat(detail.statusCode()).isEqualTo(200);
    assertThat(detail.body()).contains(rejectedOld.toString(), "REJECTED", "테스트 표시판 검토");
    assertThat(
            request(
                    "POST",
                    "/api/v1/reports",
                    owner,
                    submission(restaurant, List.of(rejectedOld)),
                    UUID.randomUUID())
                .body())
        .contains("MEDIA_NOT_FOUND");
    for (UUID kept : List.of(rejectedRecent, pendingOld, awaitingOld, shared)) {
      assertKept(kept);
      assertThat(request("GET", "/api/v1/media/" + kept, owner, null, null).statusCode())
          .isEqualTo(200);
    }
  }

  @Test
  void approvedReportKeepsPublicAndCurrentEvidenceButDropsSupersededPhotos() throws Exception {
    User owner = user(false), admin = user(true);
    UUID restaurant = restaurant();
    UUID superseded = image(owner), published = image(owner), privateEvidence = image(owner);
    String id = report(owner, restaurant, superseded);
    assertThat(
            request(
                    "PATCH",
                    "/api/v1/reports/" + id,
                    owner,
                    Map.of(
                        "expectedVersion",
                        0,
                        "submission",
                        submission(restaurant, List.of(published, privateEvidence))),
                    null)
                .statusCode())
        .isEqualTo(200);
    review(admin, id, "APPROVED", 1, List.of(published));

    cleanAll();
    assertKept(superseded);

    age(id);
    cleanAll();
    assertPurged(superseded);
    assertKept(published);
    assertKept(privateEvidence);
    assertThat(get("/api/v1/media/" + published + "/public").statusCode()).isEqualTo(200);
    assertThat(request("GET", "/api/v1/media/" + privateEvidence, owner, null, null).statusCode())
        .isEqualTo(200);
    assertThat(memberGet("/api/v1/restaurants/" + restaurant).statusCode()).isEqualTo(200);
  }

  @Test
  void closedInformationReportAttachmentsArePurgedAfterRetention() throws Exception {
    User owner = user(false), admin = user(true);
    UUID restaurant = restaurant();
    UUID dismissedOld = image(owner), resolvedRecent = image(owner), pendingOld = image(owner);
    String dismissed = informationReport(owner, restaurant, dismissedOld);
    jdbc.update(
        "INSERT INTO app.information_report_review(report_id,actor_id,decision,reason,previous_version,created_at) VALUES (?,?,'DISMISSED','테스트 기각',0,"
            + OLD
            + ")",
        UUID.fromString(dismissed),
        admin.id());
    jdbc.update(
        "UPDATE app.information_report SET state='DISMISSED',version=version+1 WHERE id=?",
        UUID.fromString(dismissed));
    String resolved = informationReport(owner, restaurant, resolvedRecent);
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/information-reports/" + resolved + "/resolution",
                    admin,
                    Map.of("expectedVersion", 0, "decision", "RESOLVED", "reason", "테스트 확인 사유"),
                    null)
                .statusCode())
        .isEqualTo(200);
    informationReport(owner, restaurant, pendingOld);
    jdbc.update(
        "UPDATE app.media SET created_at=" + OLD + " WHERE id IN (?,?,?)",
        dismissedOld,
        resolvedRecent,
        pendingOld);

    cleanAll();

    assertPurged(dismissedOld);
    assertKept(resolvedRecent);
    assertKept(pendingOld);
    var detail = request("GET", "/api/v1/information-reports/" + dismissed, owner, null, null);
    assertThat(detail.statusCode()).isEqualTo(200);
    assertThat(detail.body()).contains(dismissedOld.toString(), "DISMISSED", "테스트 기각");
    assertThat(request("GET", "/api/v1/media/" + dismissedOld, owner, null, null).statusCode())
        .isEqualTo(410);
  }

  @Test
  void withdrawnMemberPrivatePhotosArePurgedAfterRetentionButPublishedEvidenceRemains()
      throws Exception {
    User gone = user(false), leaving = user(false), admin = user(true);
    UUID restaurant = restaurant();
    UUID pendingPhoto = image(gone), published = image(gone), privateEvidence = image(gone);
    UUID signalPhoto = image(gone), leavingPhoto = image(leaving);
    report(gone, restaurant, pendingPhoto);
    String approved = report(gone, restaurant, published, privateEvidence);
    review(admin, approved, "APPROVED", 0, List.of(published));
    informationReport(gone, restaurant, signalPhoto);
    report(leaving, restaurant, leavingPhoto);
    jdbc.update(
        "UPDATE app.member SET status='WITHDRAWN',provider_subject=NULL,nickname=NULL,profile_media_id=NULL,security_version=security_version+1 WHERE id=?",
        gone.id());
    jdbc.update(
        "INSERT INTO app.member_security_history(member_id,action,reason,actor_reference,created_at) VALUES (?,'WITHDRAWN:USER','테스트 과거 탈퇴',?,"
            + OLD
            + ")",
        gone.id(),
        gone.id().toString());
    sessions.withdraw(leaving.id());

    cleanAll();

    assertPurged(pendingPhoto);
    assertPurged(signalPhoto);
    assertKept(published);
    assertKept(privateEvidence);
    assertKept(leavingPhoto);
    assertThat(get("/api/v1/media/" + published + "/public").statusCode()).isEqualTo(200);
    assertThat(request("GET", "/api/v1/media/" + pendingPhoto, admin, null, null).statusCode())
        .isEqualTo(410);
    assertThat(request("GET", "/api/v1/media/" + leavingPhoto, admin, null, null).statusCode())
        .isEqualTo(200);
  }

  @Test
  void purgeIsBatchedAndResumesAfterFileDeletionFailure() throws Exception {
    User owner = user(false), admin = user(true);
    UUID restaurant = restaurant();
    cleanAll();
    List<UUID> photos = List.of(image(owner), image(owner), image(owner));
    for (UUID photo : photos) {
      String id = report(owner, restaurant, photo);
      review(admin, id, "REJECTED", 0, List.of());
      age(id);
    }
    UUID blocked = photos.getFirst();
    jdbc.update("UPDATE app.media SET created_at=" + OLD + " WHERE id=?", blocked);
    Path clean = MEDIA_ROOT.resolve(storageKey(blocked) + ".clean");
    Files.delete(clean);
    Files.createDirectory(clean);
    Files.writeString(clean.resolve("blocker"), "test");

    cleanup.clean();
    // 삭제 대상은 DB에서 먼저 확정되므로 파일 삭제가 실패해도 다시 공개·연결되지 않는다.
    assertThat(state(blocked)).isEqualTo("PURGING");
    assertThat(request("GET", "/api/v1/media/" + blocked, owner, null, null).statusCode())
        .isEqualTo(410);
    assertThat(photos.stream().filter(photo -> state(photo).equals("PURGED")).count()).isEqualTo(1);
    assertThat(photos.stream().filter(photo -> state(photo).equals("ATTACHED")).count())
        .isEqualTo(1);

    Files.delete(clean.resolve("blocker"));
    Files.delete(clean);
    cleanAll();
    photos.forEach(this::assertPurged);
  }

  @Test
  void photoAttachedToNewReportWhileCleanupWaitsIsNotPurged() throws Exception {
    User owner = user(false), admin = user(true);
    UUID restaurant = restaurant(), reused = image(owner);
    cleanAll();
    String closed = report(owner, restaurant, reused);
    review(admin, closed, "REJECTED", 0, List.of());
    age(closed);
    try (var executor = Executors.newSingleThreadExecutor()) {
      var running =
          new TransactionTemplate(transactions)
              .execute(
                  status -> {
                    // 제보 제출과 같은 순서로 사진 행을 잠근 뒤 새 대기 제보에 연결한다.
                    media.attach(owner.id(), List.of(reused));
                    UUID report = UUID.randomUUID(), revision = UUID.randomUUID();
                    jdbc.update(
                        "INSERT INTO app.report(id,owner_id,restaurant_id,current_revision_id,state) VALUES (?,?,?,?,'PENDING')",
                        report,
                        owner.id(),
                        restaurant,
                        revision);
                    jdbc.update(
                        "INSERT INTO app.report_revision(id,report_id,body,publication_consent,consent_version) VALUES (?,?,'{}'::jsonb,true,'submission-v1')",
                        revision,
                        report);
                    jdbc.update(
                        "INSERT INTO app.report_media(revision_id,media_id) VALUES (?,?)",
                        revision,
                        reused);
                    var cleaning = executor.submit(cleanup::clean);
                    await()
                        .atMost(Duration.ofSeconds(10))
                        .until(
                            () ->
                                jdbc.queryForObject(
                                        "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%app.media%'",
                                        Integer.class)
                                    > 0);
                    return cleaning;
                  });
      running.get(10, TimeUnit.SECONDS);
    }
    assertKept(reused);
    assertThat(request("GET", "/api/v1/media/" + reused, owner, null, null).statusCode())
        .isEqualTo(200);
  }

  @Test
  void orphanFilesBehindReferencedOldFilesAreRemovedInBatches() throws Exception {
    User owner = user(false);
    cleanAll();
    List<UUID> referenced = List.of(image(owner), image(owner), image(owner));
    List<UUID> orphans = List.of(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());
    for (UUID photo : referenced) makeOld(storageKey(photo));
    for (UUID key : orphans) {
      storage.write(key, new byte[] {1}, new byte[] {2});
      makeOld(key);
    }

    cleanup.clean();
    assertThat(orphans.stream().filter(MediaRetentionIntegrationTest::hasFiles).count())
        .isEqualTo(1);
    cleanup.clean();
    assertThat(orphans).noneMatch(MediaRetentionIntegrationTest::hasFiles);
    for (UUID photo : referenced) {
      assertThat(hasFiles(storageKey(photo))).isTrue();
      assertThat(request("GET", "/api/v1/media/" + photo, owner, null, null).statusCode())
          .isEqualTo(200);
    }
  }

  @Test
  void expiredReportRequestKeysAreRemovedButReportsAndRecentKeysRemain() throws Exception {
    User owner = user(false);
    UUID restaurant = restaurant();
    String expired = report(owner, restaurant, image(owner));
    String recent = report(owner, restaurant, image(owner));
    jdbc.update(
        "UPDATE app.report_request SET expires_at=CURRENT_TIMESTAMP-interval '1 second' WHERE report_id=?",
        UUID.fromString(expired));

    reports.cleanExpiredRequests();

    assertThat(requestKeys(expired)).isZero();
    assertThat(requestKeys(recent)).isEqualTo(1);
    assertThat(request("GET", "/api/v1/reports/" + expired, owner, null, null).statusCode())
        .isEqualTo(200);
  }

  @Test
  void everyRedisKeyWrittenByTheApplicationExpires() throws Exception {
    User owner = user(false);
    report(owner, restaurant(), image(owner));
    var issued = signIn(sessions, members.requireActive(owner.id()));
    var rotated = sessions.rotate(issued.refreshToken());
    sessions.allowRefresh("203.0.113.10");
    sessions.revoke(rotated.session().id());
    sessions.revokeAll(owner.id());
    oauthRequests.save("test-retention-request", "{}");
    oauthRequests.allowStart("test-retention-address");
    searchLimiter.allow("203.0.113.11");

    var keys = redis.keys("*");
    assertThat(keys)
        .anyMatch(key -> key.startsWith("km:{auth}:session:"))
        .anyMatch(key -> key.startsWith("km:{auth}:token:"))
        .anyMatch(key -> key.startsWith("km:{auth}:member:"))
        .anyMatch(key -> key.startsWith("km:{auth}:refresh-rate:"))
        .anyMatch(key -> key.startsWith("km:oauth:"))
        .anyMatch(key -> key.startsWith("km:oauth-limit:"))
        .anyMatch(key -> key.startsWith("km:upload-limit:"))
        .anyMatch(key -> key.startsWith("km:report-limit:"))
        .anyMatch(key -> key.startsWith("rate:public-search:"));
    assertThat(keys).allMatch(key -> redis.getExpire(key) >= 0);
  }

  private int requestKeys(String report) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM app.report_request WHERE report_id=?",
        Integer.class,
        UUID.fromString(report));
  }

  private void cleanAll() {
    for (int run = 0; run < 6; run++) cleanup.clean();
  }

  private void assertPurged(UUID id) {
    var row = jdbc.queryForMap("SELECT state,purged_at,storage_key FROM app.media WHERE id=?", id);
    assertThat(row.get("state")).isEqualTo("PURGED");
    assertThat(row.get("purged_at")).isNotNull();
    assertThat(hasFiles((UUID) row.get("storage_key"))).isFalse();
  }

  private void assertKept(UUID id) {
    assertThat(state(id)).isEqualTo("ATTACHED");
    UUID key = storageKey(id);
    assertThat(Files.exists(MEDIA_ROOT.resolve(key + ".original"))).isTrue();
    assertThat(Files.exists(MEDIA_ROOT.resolve(key + ".clean"))).isTrue();
  }

  private String state(UUID id) {
    return jdbc.queryForObject("SELECT state FROM app.media WHERE id=?", String.class, id);
  }

  private UUID storageKey(UUID id) {
    return jdbc.queryForObject("SELECT storage_key FROM app.media WHERE id=?", UUID.class, id);
  }

  private static boolean hasFiles(UUID key) {
    return Files.exists(MEDIA_ROOT.resolve(key + ".original"))
        || Files.exists(MEDIA_ROOT.resolve(key + ".clean"));
  }

  private static void makeOld(UUID key) throws Exception {
    for (String suffix : List.of(".original", ".clean"))
      Files.setLastModifiedTime(MEDIA_ROOT.resolve(key + suffix), FileTime.from(Instant.EPOCH));
  }

  private void age(String report) {
    jdbc.update("UPDATE app.report SET updated_at=" + OLD + " WHERE id=?", UUID.fromString(report));
  }

  private User user(boolean admin) {
    var member = join(members, "test-retention-" + UUID.randomUUID());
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
        "가상 테스트 보존 업소 " + id);
    DomesticOriginFixture.addKimchi(jdbc, transactions, id);
    return id;
  }

  private UUID image(User user) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), "png", bytes);
    return media.upload(user.id(), bytes.toByteArray(), "image/png", "test-proof.png").id();
  }

  private String report(User owner, UUID restaurant, UUID... images) throws Exception {
    var response =
        request(
            "POST",
            "/api/v1/reports",
            owner,
            submission(restaurant, List.of(images)),
            UUID.randomUUID());
    assertThat(response.statusCode()).isEqualTo(201);
    return json.readTree(response.body()).path("id").asString();
  }

  private void review(User admin, String id, String decision, long version, List<UUID> images)
      throws Exception {
    assertThat(
            request(
                    "POST",
                    "/api/v1/admin/reports/" + id + "/reviews",
                    admin,
                    Map.of(
                        "decision",
                        decision,
                        "kimchiReviewed",
                        true,
                        "expectedVersion",
                        version,
                        "reason",
                        "테스트 표시판 검토",
                        "privacyReviewedMediaIds",
                        images),
                    null)
                .statusCode())
        .isEqualTo(200);
  }

  private String informationReport(User owner, UUID restaurant, UUID image) throws Exception {
    var response =
        request(
            "POST",
            "/api/v1/information-reports",
            owner,
            Map.of(
                "restaurantId",
                restaurant,
                "category",
                "OTHER",
                "description",
                "테스트 표시판 내용이 다릅니다",
                "mediaIds",
                List.of(image)),
            UUID.randomUUID());
    assertThat(response.statusCode()).isEqualTo(201);
    return json.readTree(response.body()).path("id").asString();
  }

  private Map<String, Object> submission(UUID restaurant, List<UUID> images) {
    return Map.of(
        "restaurantId",
        restaurant,
        "scopeName",
        "테스트 반찬 김치",
        "usage",
        "SIDE_DISH",
        "observedOn",
        LocalDate.now().toString(),
        "mediaIds",
        images,
        "publicationConsent",
        true,
        "claims",
        List.of(
            Map.of(
                "ingredientId",
                CABBAGE,
                "classification",
                "DOMESTIC",
                "originalExpression",
                "테스트 원산지 표시",
                "components",
                List.of(Map.of("kind", "DOMESTIC", "countryCode", "KR")))));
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
