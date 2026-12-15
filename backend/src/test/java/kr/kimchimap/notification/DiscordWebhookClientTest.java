package kr.kimchimap.notification;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import kr.kimchimap.notification.client.DiscordWebhookClient;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class DiscordWebhookClientTest {
  private final JsonMapper mapper = JsonMapper.builder().build();

  @Test
  void plainMessageIsJsonWithMentionsDisabled() throws Exception {
    try (var discord = new FakeDiscord()) {
      assertThat(new DiscordWebhookClient().send(discord.webhook(), "@everyone 확인", null)).isTrue();
      var request = discord.await();
      assertThat(request.contentType()).isEqualTo("application/json");
      var json = mapper.readTree(request.body());
      assertThat(json.get("content").asString()).isEqualTo("@everyone 확인");
      assertThat(json.get("allowed_mentions").get("parse").isEmpty()).isTrue();
    }
  }

  @Test
  void attachmentIsSentAsMultipartFile() throws Exception {
    try (var discord = new FakeDiscord()) {
      var file = new DiscordWebhookClient.Attachment("error 원문.txt", "첫 줄\n둘째 줄\n");
      assertThat(new DiscordWebhookClient().send(discord.webhook(), "요약", file)).isTrue();
      var request = discord.await();
      assertThat(request.contentType()).startsWith("multipart/form-data; boundary=");
      assertThat(request.body())
          .contains("name=\"payload_json\"")
          .contains("name=\"files[0]\"; filename=\"error___.txt\"")
          .contains("첫 줄\n둘째 줄\n");
    }
  }

  @Test
  void rateLimitWaitsForTheAnnouncedDelayThenRetries() throws Exception {
    List<Duration> waits = new ArrayList<>();
    try (var discord = new FakeDiscord()) {
      discord.replyNext(
          new FakeDiscord.Reply(429, Map.of("Retry-After", "2"), "{\"retry_after\":2.0}"));
      assertThat(new DiscordWebhookClient(waits::add).send(discord.webhook(), "재시도", null))
          .isTrue();
      assertThat(discord.await()).isNotNull();
      assertThat(discord.await()).isNotNull();
      assertThat(waits).hasSize(1);
      assertThat(waits.get(0)).isBetween(Duration.ofMillis(1500), Duration.ofSeconds(2));
    }
  }

  @Test
  void exhaustedBucketDelaysTheNextMessage() throws Exception {
    List<Duration> waits = new ArrayList<>();
    try (var discord = new FakeDiscord()) {
      var client = new DiscordWebhookClient(waits::add);
      discord.replyNext(
          new FakeDiscord.Reply(
              204, Map.of("X-RateLimit-Remaining", "0", "X-RateLimit-Reset-After", "1.5"), ""));
      assertThat(client.send(discord.webhook(), "첫 알림", null)).isTrue();
      assertThat(waits).isEmpty();
      assertThat(client.send(discord.webhook(), "다음 알림", null)).isTrue();
      assertThat(waits).hasSize(1);
    }
  }

  @Test
  void failuresAndRedirectsAreReportedWithoutThrowing() throws Exception {
    try (var discord = new FakeDiscord()) {
      var client = new DiscordWebhookClient(duration -> {});
      discord.replyNext(FakeDiscord.Reply.status(500));
      assertThat(client.send(discord.webhook(), "실패", null)).isFalse();
      discord.replyNext(
          new FakeDiscord.Reply(302, Map.of("Location", discord.webhook() + "/moved"), ""));
      assertThat(client.send(discord.webhook(), "이동", null)).isFalse();
      assertThat(discord.pending()).isEqualTo(2);
      for (int count = 0; count < 3; count++)
        discord.replyNext(new FakeDiscord.Reply(429, Map.of("Retry-After", "0.01"), ""));
      assertThat(client.send(discord.webhook(), "계속 제한", null)).isFalse();
    }
    assertThat(
            new DiscordWebhookClient().send(URI.create("http://127.0.0.1:1/closed"), "연결 실패", null))
        .isFalse();
  }
}
