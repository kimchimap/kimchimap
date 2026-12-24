package kr.kimchimap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.media.service.MediaCleanup;
import kr.kimchimap.media.service.MediaService;
import kr.kimchimap.member.service.MemberService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class ProfileRankingIntegrationTest extends ApplicationIntegrationSupport {
  private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

  @DynamicPropertySource
  static void imageStorage(DynamicPropertyRegistry properties) {
    String root = temporaryMediaRoot("kimchimap-profile-test-").toString();
    properties.add("app.media.root", () -> root);
  }

  @Autowired MemberService members;
  @Autowired SessionService sessions;
  @Autowired JwtService jwt;
  @Autowired MediaService media;
  @Autowired MediaCleanup cleanup;
  @Autowired PlatformTransactionManager transactions;
  private final JsonMapper json = JsonMapper.builder().build();

  private record User(UUID id, String token) {}

  @Test
  void signupIsFinishedOnlyWhenNicknameIsSaved() throws Exception {
    User user = loggedIn();
    var before = json.readTree(send("GET", "/api/v1/members/me", user, null).body());
    assertThat(before.path("registered").asBoolean()).isFalse();
    assertThat(before.path("nickname").isNull()).isTrue();
    for (var blocked :
        List.of(
            send("GET", "/api/v1/likes", user, null),
            send("GET", "/api/v1/reports", user, null),
            send("GET", "/api/v1/rankings/reports", user, null),
            send("GET", "/api/v1/catalogs/ingredients", user, null),
            upload("/api/v1/media", user, png(8, 8)))) {
      assertThat(blocked.statusCode()).isEqualTo(403);
      assertThat(blocked.body()).contains("PROFILE_REQUIRED");
    }
    assertThat(profile(user, "김", null).body()).contains("NICKNAME_INVALID");
    assertThat(profile(user, "김치 러버", null).statusCode()).isEqualTo(400);
    assertThat(profile(user, "김치맵관리자", null).body()).contains("NICKNAME_RESERVED");
    assertThat(profile(user, null, null).statusCode()).isEqualTo(400);
    assertThat(
            json.readTree(send("GET", "/api/v1/members/me", user, null).body())
                .path("registered")
                .asBoolean())
        .isFalse();

    String nickname = "Kimchi" + UUID.randomUUID().toString().substring(0, 5);
    var saved = profile(user, nickname, null);
    assertThat(saved.statusCode()).isEqualTo(200);
    assertThat(json.readTree(saved.body()).path("nickname").asString()).isEqualTo(nickname);
    var after = json.readTree(send("GET", "/api/v1/members/me", user, null).body());
    assertThat(after.path("registered").asBoolean()).isTrue();
    assertThat(after.path("nickname").asString()).isEqualTo(nickname);
    assertThat(after.path("avatarMediaId").isNull()).isTrue();
    assertThat(send("GET", "/api/v1/likes", user, null).statusCode()).isEqualTo(200);

    // 대소문자만 다른 닉네임도 같은 닉네임으로 본다. 본인이 다시 저장하는 것은 된다.
    User other = loggedIn();
    var taken = profile(other, nickname.toUpperCase(java.util.Locale.ROOT), null);
    assertThat(taken.statusCode()).isEqualTo(409);
    assertThat(taken.body()).contains("NICKNAME_TAKEN");
    assertThat(send("GET", "/api/v1/likes", other, null).statusCode()).isEqualTo(403);
    assertThat(profile(user, nickname, null).statusCode()).isEqualTo(200);

    // 가입을 마치지 않은 계정도 나갈 수 있고, 로그아웃할 수 있다.
    assertThat(send("DELETE", "/api/v1/members/me", other, null).statusCode()).isEqualTo(204);
  }

  @Test
  void avatarIsSquaredShownOnlyWhileInUseAndNeverUsableAsEvidence() throws Exception {
    User user = loggedIn(), other = registered();
    var uploaded = upload("/api/v1/media/avatars", user, png(400, 200));
    assertThat(uploaded.statusCode()).isEqualTo(201);
    var item = json.readTree(uploaded.body());
    UUID avatar = UUID.fromString(item.path("id").asString());
    assertThat(item.path("width").asInt()).isEqualTo(256);
    assertThat(item.path("height").asInt()).isEqualTo(256);
    assertThat(
            upload("/api/v1/media/avatars", user, "<svg/>".getBytes(StandardCharsets.UTF_8))
                .statusCode())
        .isEqualTo(415);
    // 프로필에 쓰기 전에는 아무에게도 보이지 않는다.
    assertThat(get("/api/v1/media/" + avatar + "/avatar").statusCode()).isEqualTo(404);
    assertThat(profile(other, nickname(), avatar).statusCode()).isEqualTo(404);
    UUID evidence = media.upload(other.id(), png(8, 8), "image/png", "proof.png").id();
    assertThat(profile(other, nickname(), evidence).statusCode()).isEqualTo(404);

    assertThat(profile(user, nickname(), avatar).statusCode()).isEqualTo(200);
    assertThat(
            json.readTree(send("GET", "/api/v1/members/me", user, null).body())
                .path("avatarMediaId")
                .asString())
        .isEqualTo(avatar.toString());
    var shown =
        client.send(
            HttpRequest.newBuilder(URI.create(base() + "/api/v1/media/" + avatar + "/avatar"))
                .GET()
                .build(),
            HttpResponse.BodyHandlers.ofByteArray());
    assertThat(shown.statusCode()).isEqualTo(200);
    assertThat(shown.headers().firstValue("content-type")).contains("image/png");
    assertThat(shown.headers().firstValue("cache-control").orElseThrow()).contains("max-age=3600");
    assertThat(shown.headers().firstValue("x-content-type-options")).contains("nosniff");
    var image = ImageIO.read(new ByteArrayInputStream(shown.body()));
    assertThat(image.getWidth()).isEqualTo(256);
    assertThat(image.getHeight()).isEqualTo(256);
    assertThat(get("/api/v1/media/" + avatar + "/public").statusCode()).isEqualTo(404);
    // 프로필 사진은 제보 증빙으로 붙일 수 없다.
    assertThatThrownBy(() -> media.attach(user.id(), List.of(avatar)))
        .isInstanceOf(ApiException.class);

    // 사진을 바꾸면 예전 사진은 바로 닫히고, 정리 작업이 파일과 행을 지운다.
    UUID next =
        UUID.fromString(
            json.readTree(upload("/api/v1/media/avatars", user, png(300, 300)).body())
                .path("id")
                .asString());
    assertThat(profile(user, nickname(), next).statusCode()).isEqualTo(200);
    assertThat(get("/api/v1/media/" + avatar + "/avatar").statusCode()).isEqualTo(404);
    assertThat(get("/api/v1/media/" + next + "/avatar").statusCode()).isEqualTo(200);
    cleanup.clean();
    assertThat(mediaRows(avatar)).isZero();
    assertThat(mediaRows(next)).isOne();

    // 탈퇴하면 닉네임과 사진 연결이 지워지고 사진도 닫힌다.
    assertThat(send("DELETE", "/api/v1/members/me", user, null).statusCode()).isEqualTo(204);
    assertThat(get("/api/v1/media/" + next + "/avatar").statusCode()).isEqualTo(404);
    assertThat(
            jdbc.queryForObject(
                "SELECT nickname IS NULL AND profile_media_id IS NULL FROM app.member WHERE id=?",
                Boolean.class,
                user.id()))
        .isTrue();
    cleanup.clean();
    assertThat(mediaRows(next)).isZero();
  }

  @Test
  void rankingCountsCurrentlyApprovedReportsByApprovalTimeAndSharesTiedRanks() throws Exception {
    Instant now = databaseNow();
    LocalDate today = LocalDate.ofInstant(now, SEOUL);
    Instant day = today.atStartOfDay(SEOUL).toInstant();
    Instant week =
        today
            .with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
            .atStartOfDay(SEOUL)
            .toInstant();
    Instant month = today.withDayOfMonth(1).atStartOfDay(SEOUL).toInstant();
    Instant yesterday = day.minus(Duration.ofHours(1)), longAgo = month.minus(Duration.ofDays(40));

    User first = registered(), second = registered(), third = registered(), none = registered();
    User unfinished = loggedIn(), suspended = registered(), reviewer = registered();
    for (Instant at : List.of(now, now, yesterday, longAgo))
      approved(first, reviewer, at, "APPROVED");
    for (Instant at : List.of(now, now)) approved(second, reviewer, at, "APPROVED");
    approved(third, reviewer, now, "APPROVED");
    // 지금 승인 상태가 아닌 제보, 가입을 마치지 않은 계정, 정지된 회원은 세지 않는다.
    approved(third, reviewer, now, "WITHDRAWN");
    approved(unfinished, reviewer, now, "APPROVED");
    for (int i = 0; i < 5; i++) approved(suspended, reviewer, now, "APPROVED");
    members.changeSecurity(suspended.id(), "USER", "SUSPENDED", "테스트 정지", "test-operator");

    var all = ranking("ALL", third);
    assertThat(all.path("period").asString()).isEqualTo("ALL");
    assertThat(all.path("since").isNull()).isTrue();
    assertThat(rows(all))
        .containsExactly(row(1, first, 4, false), row(2, second, 2, false), row(3, third, 1, true));
    assertThat(all.path("mine").path("rank").asLong()).isEqualTo(3);
    assertThat(all.path("mine").path("reports").asLong()).isEqualTo(1);
    assertThat(all.path("entries").get(0).has("memberId")).isFalse();

    var daily = ranking("DAILY", second);
    assertThat(Instant.parse(daily.path("since").asString())).isEqualTo(day);
    // 건수가 같으면 순위도 같고, 그다음 순위는 건너뛴다.
    assertThat(rows(daily)).extracting(row -> row.get("rank")).containsExactly(1L, 1L, 3L);
    assertThat(rows(daily))
        .containsExactlyInAnyOrder(
            row(1, first, 2, false), row(1, second, 2, true), row(3, third, 1, false));
    assertThat(daily.path("mine").path("rank").asLong()).isEqualTo(1);

    long weekly = 2 + (yesterday.isBefore(week) ? 0 : 1),
        monthly = 2 + (yesterday.isBefore(month) ? 0 : 1);
    assertThat(reportsOf(ranking("WEEKLY", first), first)).isEqualTo(weekly);
    assertThat(Instant.parse(ranking("WEEKLY", first).path("since").asString())).isEqualTo(week);
    assertThat(reportsOf(ranking("MONTHLY", first), first)).isEqualTo(monthly);
    assertThat(Instant.parse(ranking("MONTHLY", first).path("since").asString())).isEqualTo(month);

    // 승인된 제보가 없는 회원은 순위 없이 0건으로 답한다.
    var empty = ranking("DAILY", none);
    assertThat(empty.path("mine").path("rank").isNull()).isTrue();
    assertThat(empty.path("mine").path("reports").asLong()).isZero();
    assertThat(rows(empty)).noneMatch(row -> (boolean) row.get("me"));

    // 닉네임을 정하지 않은 관리자는 볼 수는 있지만 순위에 오르지 않는다.
    var administrator =
        members.createAdministrator("rank" + UUID.randomUUID().toString().substring(0, 8), "test");
    User admin =
        new User(
            administrator.id(), jwt.issue(sessions.createAdministrator(administrator).session()));
    var seen = send("GET", "/api/v1/rankings/reports?period=ALL", admin, null);
    assertThat(seen.statusCode()).isEqualTo(200);
    assertThat(json.readTree(seen.body()).path("mine").isNull()).isTrue();

    assertThat(send("GET", "/api/v1/rankings/reports?period=YEARLY", first, null).statusCode())
        .isEqualTo(400);
    assertThat(get("/api/v1/rankings/reports").statusCode()).isEqualTo(401);
    assertThat(ranking("ALL", first).path("entries").size())
        .isEqualTo(
            json.readTree(send("GET", "/api/v1/rankings/reports", first, null).body())
                .path("entries")
                .size());
  }

  private JsonNode ranking(String period, User user) throws Exception {
    var response = send("GET", "/api/v1/rankings/reports?period=" + period, user, null);
    assertThat(response.statusCode()).isEqualTo(200);
    return json.readTree(response.body());
  }

  private List<Map<String, Object>> rows(JsonNode ranking) {
    return ranking
        .path("entries")
        .valueStream()
        .map(
            entry ->
                Map.<String, Object>of(
                    "rank", entry.path("rank").asLong(),
                    "nickname", entry.path("nickname").asString(),
                    "reports", entry.path("reports").asLong(),
                    "me", entry.path("me").asBoolean()))
        .toList();
  }

  private Map<String, Object> row(long rank, User user, long reports, boolean me) {
    return Map.of("rank", rank, "nickname", nicknameOf(user), "reports", reports, "me", me);
  }

  private long reportsOf(JsonNode ranking, User user) {
    String nickname = nicknameOf(user);
    return rows(ranking).stream()
        .filter(row -> row.get("nickname").equals(nickname))
        .mapToLong(row -> (long) row.get("reports"))
        .findFirst()
        .orElse(0);
  }

  private String nicknameOf(User user) {
    return jdbc.queryForObject(
        "SELECT nickname FROM app.member WHERE id=?", String.class, user.id());
  }

  /** 승인 시각을 정해 두려고 제출본과 검토 이력을 직접 넣는다. 가게와 원산지 기록은 순위에 쓰이지 않는다. */
  private void approved(User owner, User reviewer, Instant at, String state) {
    UUID report = UUID.randomUUID(), revision = UUID.randomUUID(), restaurant = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO app.restaurant(id,name,address,business_status,coordinate_status,published) VALUES (?,?,'테스트 주소','OPEN','MISSING',false)",
        restaurant,
        "가상 테스트 랭킹 업소 " + restaurant);
    var time = at.atOffset(ZoneOffset.UTC);
    new TransactionTemplate(transactions)
        .executeWithoutResult(
            status -> {
              jdbc.update(
                  "INSERT INTO app.report(id,owner_id,restaurant_id,current_revision_id,state,version) VALUES (?,?,?,?,?,1)",
                  report,
                  owner.id(),
                  restaurant,
                  revision,
                  state);
              jdbc.update(
                  "INSERT INTO app.report_revision(id,report_id,body,publication_consent,consent_version) VALUES (?,?,'{}'::jsonb,true,'submission-v1')",
                  revision,
                  report);
              jdbc.update(
                  "INSERT INTO app.report_review(id,report_id,revision_id,actor_id,decision,reason,previous_version,created_at) VALUES (?,?,?,?,'APPROVED','테스트 승인',0,?)",
                  UUID.randomUUID(),
                  report,
                  revision,
                  reviewer.id(),
                  time);
            });
  }

  private int mediaRows(UUID id) {
    return jdbc.queryForObject("SELECT count(*) FROM app.media WHERE id=?", Integer.class, id);
  }

  private User loggedIn() {
    var member = members.loginWithVerifiedKakaoSubject("test-profile-" + UUID.randomUUID());
    return new User(member.id(), jwt.issue(sessions.create(member).session()));
  }

  private User registered() {
    var member = join(members, "test-profile-" + UUID.randomUUID());
    return new User(member.id(), jwt.issue(sessions.create(member).session()));
  }

  private HttpResponse<String> profile(User user, String nickname, UUID avatar) throws Exception {
    var body = new java.util.HashMap<String, Object>();
    body.put("nickname", nickname);
    body.put("avatarMediaId", avatar);
    return send("PUT", "/api/v1/members/me/profile", user, body);
  }

  private HttpResponse<String> send(String method, String path, User user, Object body)
      throws Exception {
    var request =
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", "Bearer " + user.token());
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

  private HttpResponse<String> upload(String path, User user, byte[] bytes) throws Exception {
    String boundary = "test-boundary-" + UUID.randomUUID();
    var body = new ByteArrayOutputStream();
    body.write(
        ("--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"face.png\"\r\nContent-Type: image/png\r\n\r\n")
            .getBytes(StandardCharsets.UTF_8));
    body.write(bytes);
    body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", "Bearer " + user.token())
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private static byte[] png(int width, int height) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", bytes);
    return bytes.toByteArray();
  }
}
