package kr.kimchimap;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.member.service.MemberService;
import kr.kimchimap.notification.FakeDiscord;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** 실제 DB·Redis와 로컬 가짜 웹훅으로 커밋 뒤 알림을 확인한다. 실제 Discord로는 보내지 않는다. */
class MemberNotificationIntegrationTest extends ApplicationIntegrationSupport {
  private static final FakeDiscord OPERATIONS = start();
  private static final FakeDiscord ERRORS = start();

  @Autowired MemberService members;
  @Autowired SessionService sessions;
  @Autowired JwtService jwt;

  private static FakeDiscord start() {
    try {
      return new FakeDiscord();
    } catch (IOException exception) {
      throw new UncheckedIOException(exception);
    }
  }

  @DynamicPropertySource
  static void webhooks(DynamicPropertyRegistry properties) {
    properties.add(
        "app.notification.operations-webhook-url", () -> OPERATIONS.webhook().toString());
    properties.add("app.notification.error-webhook-url", () -> ERRORS.webhook().toString());
  }

  @AfterAll
  static void stop() {
    OPERATIONS.close();
    ERRORS.close();
  }

  @Test
  void joinAndWithdrawalAreAnnouncedAfterCommitWithCurrentMemberCount() throws Exception {
    String subject = "test-notify-" + UUID.randomUUID();
    long before = count();
    // 처음 로그인한 것만으로는 가입이 아니다. 닉네임을 정해야 가입으로 알린다.
    var member = members.loginWithVerifiedKakaoSubject(subject);
    assertThat(OPERATIONS.awaitBriefly()).isNull();
    String nickname = nickname();
    members.saveProfile(member.id(), nickname, null, false);
    assertThat(OPERATIONS.await().body())
        .contains("[회원] 신규 가입")
        .contains("현재 전체 회원 수: " + (before + 1) + "명")
        .doesNotContain(subject)
        .doesNotContain(nickname)
        .doesNotContain(member.id().toString());
    assertThat(members.loginWithVerifiedKakaoSubject(subject).id()).isEqualTo(member.id());
    members.saveProfile(member.id(), nickname(), null, false);
    assertThat(OPERATIONS.awaitBriefly()).isNull();
    String access = jwt.issue(sessions.create(member).session());
    var response =
        client.send(
            HttpRequest.newBuilder(URI.create(base() + "/api/v1/members/me"))
                .header("Authorization", "Bearer " + access)
                .DELETE()
                .build(),
            HttpResponse.BodyHandlers.ofString());
    assertThat(response.statusCode()).isEqualTo(204);
    assertThat(OPERATIONS.await().body())
        .contains("[회원] 탈퇴")
        .contains("현재 전체 회원 수: " + before + "명");
    assertThat(count()).isEqualTo(before);
    // 프로필 등록 전에 나간 계정은 가입한 적이 없으므로 탈퇴로도 알리지 않는다.
    var unfinished = members.loginWithVerifiedKakaoSubject("test-notify-" + UUID.randomUUID());
    members.changeSecurity(
        unfinished.id(), "USER", "WITHDRAWN", "본인 회원 탈퇴", unfinished.id().toString());
    assertThat(OPERATIONS.awaitBriefly()).isNull();
  }

  @Test
  void errorLogsReachTheErrorChannelWithStackAndWithoutSecrets() throws Exception {
    LoggerFactory.getLogger("kr.kimchimap.report.service.ReportService")
        .error("저장 실패 password=synthetic-pass", new IllegalStateException("통합 검증용 오류"));
    assertThat(ERRORS.await().body())
        .contains("[오류] 국산김치맵 test")
        .contains("java.lang.IllegalStateException: 통합 검증용 오류")
        .contains("password=[가림]")
        .doesNotContain("synthetic-pass");
  }

  private long count() {
    return jdbc.queryForObject(
        "SELECT count(*) FROM app.member WHERE provider='KAKAO' AND status<>'WITHDRAWN' AND nickname IS NOT NULL",
        Long.class);
  }
}
