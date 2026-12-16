package kr.kimchimap.notification;

import static org.assertj.core.api.Assertions.assertThat;

import kr.kimchimap.notification.service.SecretRedactor;
import org.junit.jupiter.api.Test;

class SecretRedactorTest {
  @Test
  void credentialsAreHiddenBeforeLeavingTheServer() {
    String webhook =
        "https://discord.com/api/" + "webhooks/123456789012345678/synthetic-TOKEN_value";
    String jwt = "eyJhbGciOiJSUzI1NiJ9" + ".eyJzdWIiOiJ0ZXN0In0" + ".c2lnbmF0dXJl";
    String refresh = "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8S9t0U1v";
    String text =
        String.join(
            "\n",
            "전송 실패 " + webhook,
            "Authorization: Bearer " + jwt,
            "Cookie: km-local-refresh=" + refresh + "; other=1",
            "token " + jwt + " 거부",
            "password=synthetic-pass client_secret: \"synthetic secret\" api_key='k-1'",
            "jdbc 연결 postgresql://kimchimap_app:synthetic-db-pass@db:5432/kimchimap",
            "callback?code=synthetic-code&state=synthetic-state&next=1",
            "세션 km:{auth}:token:" + refresh,
            "문의 tester@example.invalid");
    String redacted = SecretRedactor.redact(text);
    assertThat(redacted)
        .doesNotContain("synthetic-TOKEN_value")
        .doesNotContain(jwt)
        .doesNotContain(refresh)
        .doesNotContain("synthetic-pass")
        .doesNotContain("synthetic secret")
        .doesNotContain("k-1")
        .doesNotContain("synthetic-db-pass")
        .doesNotContain("synthetic-code")
        .doesNotContain("synthetic-state")
        .doesNotContain("tester@example.invalid");
    assertThat(redacted)
        .contains("[가림:webhook]")
        .contains("Authorization: [가림]")
        .contains("Cookie: [가림]")
        .contains("password=[가림]")
        .contains("kimchimap_app:[가림]@db:5432")
        .contains("next=1");
  }

  @Test
  void stackFramesAndTraceIdentifiersStayReadable() {
    String stack =
        String.join(
            "\n",
            "kr.kimchimap.global.web.ApiException: 로그인이 만료되었습니다.",
            "\tat kr.kimchimap.auth.service.TokenSecrets.hash(TokenSecrets.java:21)",
            "\tat kr.kimchimap.auth.service.SessionService.rotate(SessionService.java:71)",
            "\tat org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler.logout(CookieClearingLogoutHandler.java:45)",
            "Caused by: org.springframework.security.oauth2.server.resource.InvalidBearerTokenException: Invalid token",
            "추적 ID 0f8fad5b-d9cb-469f-a165-70867728950e");
    assertThat(SecretRedactor.redact(stack)).isEqualTo(stack);
  }
}
