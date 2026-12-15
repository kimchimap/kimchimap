package kr.kimchimap.notification.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicReference;
import kr.kimchimap.notification.FakeDiscord;
import kr.kimchimap.notification.client.DiscordWebhookClient;
import org.junit.jupiter.api.Test;

class ErrorNotifierTest {
  private static final Instant NOW = Instant.parse("2026-12-15T12:00:00Z");

  private static ErrorReport report(String message, String stack) {
    return new ErrorReport(
        NOW,
        "kr.kimchimap.global.web.ApiExceptionHandler",
        message,
        stack,
        "POST",
        "/api/v1/reports",
        "0f8fad5b-d9cb-469f-a165-70867728950e");
  }

  private static String stack(String type, int frames) {
    var text = new StringBuilder(type + ": 처리 실패");
    for (int index = 0; index < frames; index++)
      text.append("\n\tat kr.kimchimap.report.service.ReportService.step")
          .append(index)
          .append("(ReportService.java:")
          .append(100 + index)
          .append(")");
    return text.toString();
  }

  private static ErrorNotifier notifier(FakeDiscord discord, Clock clock, Duration window) {
    return new ErrorNotifier(
        new DiscordWebhookClient(), discord.webhook(), "abc1234", "prod", clock, window, 10);
  }

  @Test
  void shortErrorCarriesRequestContextAndFullStackInline() throws Exception {
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofMinutes(5));
      assertThat(notifier.report(report("요청 처리 실패", stack("java.lang.IllegalStateException", 3))))
          .isTrue();
      String body = discord.await().body();
      assertThat(body)
          .contains("[오류] 국산김치맵 prod")
          .contains("2026-12-15 21:00:00 KST")
          .contains("요청: POST /api/v1/reports")
          .contains("추적 ID: 0f8fad5b-d9cb-469f-a165-70867728950e")
          .contains("버전: abc1234")
          .contains("java.lang.IllegalStateException: 처리 실패")
          .contains("ReportService.step2(ReportService.java:102)");
      notifier.stop();
    }
  }

  @Test
  void longStackIsAttachedAsCompleteRedactedFile() throws Exception {
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofMinutes(5));
      String secret = "password=synthetic-pass";
      notifier.report(report("실패 " + secret, stack("java.lang.RuntimeException", 80)));
      var request = discord.await();
      assertThat(request.contentType()).startsWith("multipart/form-data");
      assertThat(request.body())
          .contains("원문 전체는 첨부 파일에 있습니다.")
          .contains("filename=\"error-20261215-210000-0f8fad5b.txt\"")
          .contains("ReportService.step0(ReportService.java:100)")
          .contains("ReportService.step79(ReportService.java:179)")
          .contains("password=[가림]")
          .doesNotContain("synthetic-pass");
      notifier.stop();
    }
  }

  @Test
  void repeatedErrorIsSentOnceThenSummarized() throws Exception {
    var now = new AtomicReference<>(NOW);
    Clock clock =
        new Clock() {
          @Override
          public java.time.ZoneId getZone() {
            return ZoneOffset.UTC;
          }

          @Override
          public Clock withZone(java.time.ZoneId zone) {
            return this;
          }

          @Override
          public Instant instant() {
            return now.get();
          }
        };
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord, clock, Duration.ofMinutes(5));
      String stack = stack("java.lang.IllegalStateException", 6);
      assertThat(notifier.report(report("회원 1 처리 실패", stack))).isTrue();
      for (int count = 0; count < 4; count++)
        assertThat(notifier.report(report("회원 " + (count + 2) + " 처리 실패", stack))).isFalse();
      assertThat(notifier.report(report("다른 실패", stack("java.io.IOException", 6)))).isTrue();
      assertThat(discord.await()).isNotNull();
      assertThat(discord.await()).isNotNull();
      assertThat(discord.awaitBriefly()).isNull();
      now.set(NOW.plus(Duration.ofMinutes(6)));
      var summary = discord.await();
      assertThat(summary.body())
          .contains("[오류 반복]")
          .contains("4회 더 발생")
          .contains("java.lang.IllegalStateException");
      assertThat(discord.awaitBriefly()).isNull();
      notifier.stop();
    }
  }

  @Test
  void fullQueueDropsInsteadOfBlockingAndReportsTheLoss() throws Exception {
    var entered = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    try (var discord = new FakeDiscord()) {
      var client =
          new DiscordWebhookClient() {
            @Override
            public boolean send(java.net.URI webhook, String content, Attachment attachment) {
              entered.countDown();
              try {
                release.await();
              } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
              }
              return super.send(webhook, content, attachment);
            }
          };
      var notifier =
          new ErrorNotifier(
              client,
              discord.webhook(),
              "abc1234",
              "prod",
              Clock.fixed(NOW, ZoneOffset.UTC),
              Duration.ofMinutes(5),
              2);
      assertThat(notifier.report(report("첫 오류", stack("a.First", 1)))).isTrue();
      entered.await();
      assertThat(notifier.report(report("둘째", stack("a.Second", 1)))).isTrue();
      assertThat(notifier.report(report("셋째", stack("a.Third", 1)))).isTrue();
      long started = System.nanoTime();
      assertThat(notifier.report(report("넷째", stack("a.Fourth", 1)))).isFalse();
      assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(1));
      release.countDown();
      assertThat(discord.await().body()).contains("a.First");
      assertThat(discord.await().body()).contains("a.Second").contains("1건을 버렸습니다");
      assertThat(discord.await().body()).contains("a.Third");
      notifier.stop();
    }
  }

  @Test
  void disabledOrFailingChannelNeverThrows() throws Exception {
    var disabled =
        new ErrorNotifier(
            new DiscordWebhookClient(),
            null,
            "local",
            "test",
            Clock.fixed(NOW, ZoneOffset.UTC),
            Duration.ofMinutes(5),
            10);
    assertThat(disabled.enabled()).isFalse();
    assertThat(disabled.report(report("꺼짐", null))).isFalse();
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord, Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofMinutes(5));
      discord.replyNext(FakeDiscord.Reply.status(500));
      assertThat(notifier.report(report("전송 실패", null))).isTrue();
      assertThat(discord.await()).isNotNull();
      assertThat(notifier.report(report("다음 오류 발생", stack("a.Next", 1)))).isTrue();
      assertThat(discord.await().body()).contains("a.Next");
      notifier.stop();
    }
  }
}
