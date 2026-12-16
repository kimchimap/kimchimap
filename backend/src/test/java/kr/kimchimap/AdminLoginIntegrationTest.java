package kr.kimchimap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import kr.kimchimap.auth.config.AdminAccountCommand;
import kr.kimchimap.auth.service.AdminAccountService;
import kr.kimchimap.auth.service.OneTimePassword;
import kr.kimchimap.member.service.MemberService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.support.GenericApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class AdminLoginIntegrationTest extends ApplicationIntegrationSupport {
  private static final String ORIGIN = "http://localhost:5173";
  private static final String PASSWORD = "test-password-1234";
  private final JsonMapper json = JsonMapper.builder().build();
  @Autowired AdminAccountService accounts;
  @Autowired MemberService members;
  private String loginId;
  private UUID member;

  @BeforeEach
  void createAccount() {
    redis.delete(redis.keys("km:{auth}:admin-attempts:*"));
    loginId = "test-" + UUID.randomUUID().toString().substring(0, 12);
    member = accounts.create(loginId, PASSWORD, "test-operator");
  }

  @Test
  void firstLoginLinksOtpAndLaterLoginsRequireFreshCode() throws Exception {
    var first = accepted(PASSWORD);
    String secretText = first.path("otpSecret").asString();
    byte[] secret = decode(secretText);
    assertThat(first.path("otpUri").asString())
        .startsWith("otpauth://totp/")
        .contains(":" + loginId + "?secret=" + secretText + "&issuer=");
    assertThat(storedSecret()).isNull();

    var wrong = code(first, wrongCode(secret));
    assertThat(wrong.statusCode()).isEqualTo(401);
    assertThat(wrong.body()).contains("ADMIN_CODE_INVALID");
    assertThat(storedSecret()).isNull();

    long step = currentStep();
    var linked = code(first, OneTimePassword.code(secret, step - 1));
    assertThat(linked.statusCode()).isEqualTo(204);
    assertThat(storedSecret()).isNotNull().isNotEqualTo(secret);
    assertThat(code(first, OneTimePassword.code(secret, step)).body())
        .contains("ADMIN_LOGIN_EXPIRED");

    var second = accepted(PASSWORD);
    assertThat(second.has("otpSecret")).isFalse();
    assertThat(second.has("otpUri")).isFalse();
    assertThat(code(second, OneTimePassword.code(secret, step - 1)).body())
        .as("한 번 쓴 번호는 다시 받지 않는다")
        .contains("ADMIN_CODE_INVALID");
    assertThat(code(second, OneTimePassword.code(secret, step)).statusCode()).isEqualTo(204);
  }

  @Test
  void administratorSessionUsesBackofficeAndMemberService() throws Exception {
    var first = accepted(PASSWORD);
    var response =
        code(
            first, OneTimePassword.code(decode(first.path("otpSecret").asString()), currentStep()));
    String refresh =
        response.headers().allValues("set-cookie").stream()
            .filter(value -> value.startsWith("km-local-refresh="))
            .findFirst()
            .orElseThrow();
    assertThat(refresh).contains("HttpOnly", "SameSite=Lax");
    assertThat(Integer.parseInt(refresh.replaceAll(".*Max-Age=([0-9]+).*", "$1")))
        .isBetween(1, (int) Duration.ofHours(12).toSeconds());
    var refreshed = post("/api/v1/auth/refresh", null, refresh.split(";", 2)[0], ORIGIN);
    String access = json.readTree(refreshed.body()).path("accessToken").asString();

    assertThat(bearer("GET", "/api/v1/members/me", access).body()).contains("ADMIN");
    assertThat(bearer("GET", "/api/v1/admin/ingestion/jobs", access).statusCode()).isEqualTo(200);
    for (String path :
        new String[] {"/api/v1/likes", "/api/v1/reports", "/api/v1/information-reports"})
      assertThat(bearer("GET", path, access).statusCode()).as(path).isEqualTo(200);

    var withdrawal = bearer("DELETE", "/api/v1/members/me", access);
    assertThat(withdrawal.statusCode()).isEqualTo(409);
    assertThat(withdrawal.body()).contains("ADMIN_WITHDRAWAL_UNAVAILABLE");
    assertThat(bearer("GET", "/api/v1/members/me", access).statusCode()).isEqualTo(200);

    accounts.suspend(loginId, "test-operator");
    assertThat(bearer("GET", "/api/v1/members/me", access).statusCode()).isEqualTo(401);
  }

  @Test
  void hidesWhichPartOfLoginWasWrong() throws Exception {
    var wrongPassword = password(loginId, "wrong-password-1234");
    var unknownAccount = password("unknown-administrator", PASSWORD);
    accounts.suspend(loginId, "test-operator");
    var suspended = password(loginId, PASSWORD);
    for (var response : java.util.List.of(wrongPassword, unknownAccount, suspended)) {
      assertThat(response.statusCode()).isEqualTo(401);
      assertThat(json.readTree(response.body()).path("code").asString())
          .isEqualTo("ADMIN_LOGIN_INVALID");
    }
    accounts.activate(loginId, "test-operator");
    assertThat(password(loginId, PASSWORD).statusCode()).isEqualTo(200);
  }

  @Test
  void limitsRepeatedPasswordAndCodeAttempts() throws Exception {
    for (int attempt = 0; attempt < 10; attempt++)
      assertThat(password(loginId, "wrong-password-1234").statusCode()).isEqualTo(401);
    assertThat(password(loginId, PASSWORD).statusCode()).isEqualTo(429);

    redis.delete(redis.keys("km:{auth}:admin-attempts:*"));
    var first = accepted(PASSWORD);
    byte[] secret = decode(first.path("otpSecret").asString());
    for (int attempt = 0; attempt < 10; attempt++)
      assertThat(code(first, wrongCode(secret)).statusCode()).isEqualTo(401);
    var limited = code(first, OneTimePassword.code(secret, currentStep()));
    assertThat(limited.statusCode()).isEqualTo(429);
    assertThat(limited.body()).contains("ADMIN_LOGIN_LIMITED");
    assertThat(storedSecret()).isNull();
  }

  @Test
  void passwordChangeAndOtpResetInvalidateEarlierSteps() throws Exception {
    var pending = accepted(PASSWORD);
    accounts.changePassword(loginId, "changed-password-1234", "test-operator");
    String valid =
        OneTimePassword.code(decode(pending.path("otpSecret").asString()), currentStep());
    assertThat(code(pending, valid).body()).contains("ADMIN_LOGIN_EXPIRED");
    assertThat(password(loginId, PASSWORD).statusCode()).isEqualTo(401);

    var linking = accepted("changed-password-1234");
    byte[] secret = decode(linking.path("otpSecret").asString());
    assertThat(code(linking, OneTimePassword.code(secret, currentStep())).statusCode())
        .isEqualTo(204);
    accounts.unlinkOtp(loginId, "test-operator");
    var again = accepted("changed-password-1234");
    assertThat(decode(again.path("otpSecret").asString())).isNotEqualTo(secret);
    assertThat(
            jdbc.queryForList(
                "SELECT reason FROM app.member_security_history WHERE member_id=? ORDER BY id",
                String.class,
                member))
        .containsExactly("관리자 계정 생성", "관리자 비밀번호 변경", "관리자 OTP 연결 해제");
  }

  @Test
  void rejectsForeignOriginMissingCsrfAndMalformedInput() throws Exception {
    var body = Map.of("loginId", loginId, "password", PASSWORD);
    assertThat(
            post("/api/v1/auth/admin/password", body, "", "https://untrusted.invalid").statusCode())
        .isEqualTo(403);
    var withoutCsrf =
        HttpRequest.newBuilder(URI.create(base() + "/api/v1/auth/admin/password"))
            .header("Origin", ORIGIN)
            .header("Content-Type", "application/json")
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build();
    assertThat(client.send(withoutCsrf, HttpResponse.BodyHandlers.ofString()).statusCode())
        .isEqualTo(403);
    assertThat(
            post(
                    "/api/v1/auth/admin/code",
                    Map.of("challenge", "short", "code", "12345"),
                    "",
                    ORIGIN)
                .statusCode())
        .isEqualTo(400);
  }

  @Test
  void accountCommandReadsPasswordFromStandardInputOnly() throws Exception {
    String created = loginId + "-cli";
    var original = System.in;
    try {
      System.setIn(new ByteArrayInputStream((PASSWORD + "\n").getBytes(StandardCharsets.UTF_8)));
      command("create", created);
    } finally {
      System.setIn(original);
    }
    assertThat(password(created, PASSWORD).statusCode()).isEqualTo(200);
    assertThatThrownBy(() -> accounts.create(created, PASSWORD, "test-operator"))
        .isInstanceOf(IllegalArgumentException.class);
    command("suspend", created);
    assertThat(password(created, PASSWORD).statusCode()).isEqualTo(401);
    assertThatThrownBy(() -> command("promote", created))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> accounts.create("Bad Id", PASSWORD, "test-operator"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> accounts.create(loginId + "-x", "too-short", "test-operator"))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void administratorsAreNotCountedAsMembers() {
    long before = members.countExcludingWithdrawn();
    accounts.create(loginId + "-count", PASSWORD, "test-operator");
    assertThat(members.countExcludingWithdrawn()).isEqualTo(before);
  }

  private void command(String command, String id) throws Exception {
    new AdminAccountCommand(accounts, new GenericApplicationContext(), command, id).execute();
  }

  private JsonNode accepted(String password) throws Exception {
    var response = password(loginId, password);
    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("cache-control")).hasValue("no-store");
    return json.readTree(response.body());
  }

  private HttpResponse<String> password(String id, String password) throws Exception {
    return post(
        "/api/v1/auth/admin/password", Map.of("loginId", id, "password", password), "", ORIGIN);
  }

  private HttpResponse<String> code(JsonNode accepted, String code) throws Exception {
    return post(
        "/api/v1/auth/admin/code",
        Map.of("challenge", accepted.path("challenge").asString(), "code", code),
        "",
        ORIGIN);
  }

  private HttpResponse<String> post(String path, Object body, String cookie, String origin)
      throws Exception {
    var csrf = get("/api/v1/auth/csrf");
    String csrfCookie = csrf.headers().firstValue("set-cookie").orElseThrow().split(";", 2)[0];
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Origin", origin)
            .header("X-CSRF-TOKEN", json.readTree(csrf.body()).path("token").asString())
            .header("Cookie", cookie.isEmpty() ? csrfCookie : csrfCookie + "; " + cookie)
            .header("Content-Type", "application/json")
            .POST(
                body == null
                    ? HttpRequest.BodyPublishers.noBody()
                    : HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<String> bearer(String method, String path, String access) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", "Bearer " + access)
            .method(method, HttpRequest.BodyPublishers.noBody())
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private byte[] storedSecret() {
    return jdbc.queryForObject(
        "SELECT otp_secret FROM app.admin_credential WHERE member_id=?", byte[].class, member);
  }

  /** 요청하는 사이에 30초 구간이 넘어가지 않게, 끝에 가까우면 다음 구간까지 기다린다. */
  private static long currentStep() throws InterruptedException {
    long remaining = 30_000 - Instant.now().toEpochMilli() % 30_000;
    if (remaining < 5_000) Thread.sleep(remaining);
    return Instant.now().getEpochSecond() / 30;
  }

  private static String wrongCode(byte[] secret) throws InterruptedException {
    long step = currentStep();
    for (int candidate = 0; ; candidate++) {
      String code = "%06d".formatted(candidate);
      boolean valid = false;
      for (long near = step - 2; near <= step + 2; near++)
        valid |= OneTimePassword.code(secret, near).equals(code);
      if (!valid) return code;
    }
  }

  private static byte[] decode(String text) {
    var bits = new StringBuilder();
    for (char letter : text.toCharArray())
      bits.append(
          "%5s"
              .formatted(Integer.toBinaryString("ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(letter)))
              .replace(' ', '0'));
    byte[] secret = new byte[bits.length() / 8];
    for (int index = 0; index < secret.length; index++)
      secret[index] = (byte) Integer.parseInt(bits.substring(index * 8, index * 8 + 8), 2);
    return secret;
  }
}
