package kr.kimchimap.notification.client;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.json.JsonMapper;

/** Discord 수신 웹훅 전송. 주소는 비밀값이므로 로그와 예외 메시지에 남기지 않는다. */
public class DiscordWebhookClient {
  public static final int CONTENT_LIMIT = 2000;
  private static final int ATTACHMENT_LIMIT_BYTES = 4 * 1024 * 1024;
  private static final Duration LONGEST_WAIT = Duration.ofSeconds(30);

  public record Attachment(String filename, String content) {}

  @FunctionalInterface
  public interface Pause {
    void await(Duration duration) throws InterruptedException;
  }

  private static final Logger log = LoggerFactory.getLogger(DiscordWebhookClient.class);
  private final HttpClient http =
      HttpClient.newBuilder()
          .version(HttpClient.Version.HTTP_1_1)
          .connectTimeout(Duration.ofSeconds(3))
          .followRedirects(HttpClient.Redirect.NEVER)
          .build();
  private final JsonMapper mapper = JsonMapper.builder().build();
  private final Map<URI, Long> blockedUntilNanos = new ConcurrentHashMap<>();
  private final Pause pause;

  public DiscordWebhookClient() {
    this(duration -> Thread.sleep(duration.toMillis()));
  }

  public DiscordWebhookClient(Pause pause) {
    this.pause = pause;
  }

  /** 전송 성공 여부만 돌려준다. 실패는 호출 흐름으로 전파하지 않는다. */
  public boolean send(URI webhook, String content, Attachment attachment) {
    try {
      String text =
          content.length() > CONTENT_LIMIT ? content.substring(0, CONTENT_LIMIT) : content;
      for (int attempt = 0; attempt < 3; attempt++) {
        awaitRateLimit(webhook);
        HttpResponse<String> response =
            http.send(request(webhook, text, attachment), HttpResponse.BodyHandlers.ofString());
        rememberRateLimit(webhook, response);
        int status = response.statusCode();
        if (status >= 200 && status < 300) return true;
        if (status != 429) {
          log.warn("Discord 알림 전송 실패: status={}", status);
          return false;
        }
      }
      log.warn("Discord 요청 제한이 계속되어 알림을 버렸습니다.");
      return false;
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      return false;
    } catch (IOException | RuntimeException exception) {
      log.warn("Discord 알림 전송 실패: type={}", exception.getClass().getSimpleName());
      return false;
    }
  }

  private void awaitRateLimit(URI webhook) throws InterruptedException {
    Long until = blockedUntilNanos.remove(webhook);
    if (until == null) return;
    long remaining = until - System.nanoTime();
    if (remaining > 0) pause.await(Duration.ofNanos(remaining));
  }

  private void rememberRateLimit(URI webhook, HttpResponse<String> response) {
    Duration wait = null;
    if (response.statusCode() == 429) {
      wait = seconds(response.headers().firstValue("Retry-After").orElse(null));
      if (wait == null) wait = retryAfterFromBody(response.body());
      if (wait == null) wait = Duration.ofSeconds(5);
    } else if ("0".equals(response.headers().firstValue("X-RateLimit-Remaining").orElse(null))) {
      wait = seconds(response.headers().firstValue("X-RateLimit-Reset-After").orElse(null));
    }
    if (wait == null || wait.isZero() || wait.isNegative()) return;
    if (wait.compareTo(LONGEST_WAIT) > 0) wait = LONGEST_WAIT;
    blockedUntilNanos.put(webhook, System.nanoTime() + wait.toNanos());
  }

  private Duration retryAfterFromBody(String body) {
    try {
      var value = mapper.readTree(body).get("retry_after");
      return value == null || !value.isNumber() ? null : millis(value.asDouble());
    } catch (RuntimeException exception) {
      return null;
    }
  }

  private static Duration seconds(String value) {
    if (value == null) return null;
    try {
      return millis(Double.parseDouble(value.trim()));
    } catch (NumberFormatException exception) {
      return null;
    }
  }

  private static Duration millis(double seconds) {
    if (Double.isNaN(seconds) || seconds < 0) return null;
    return Duration.ofMillis((long) Math.ceil(Math.min(seconds, 3600) * 1000));
  }

  private HttpRequest request(URI webhook, String content, Attachment attachment) {
    // 오류 원문에 섞인 문자열이 전체 호출을 일으키지 않게 멘션 해석을 끈다.
    String payload =
        mapper.writeValueAsString(
            Map.of("content", content, "allowed_mentions", Map.of("parse", List.of())));
    var builder = HttpRequest.newBuilder(webhook).timeout(Duration.ofSeconds(10));
    if (attachment == null) {
      return builder
          .header("Content-Type", "application/json")
          .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
          .build();
    }
    String boundary = "kimchimap-" + UUID.randomUUID();
    byte[] file = attachment.content().getBytes(StandardCharsets.UTF_8);
    if (file.length > ATTACHMENT_LIMIT_BYTES) {
      byte[] notice = "\n[첨부 크기 제한으로 뒷부분을 잘랐습니다]\n".getBytes(StandardCharsets.UTF_8);
      byte[] limited = new byte[ATTACHMENT_LIMIT_BYTES + notice.length];
      System.arraycopy(file, 0, limited, 0, ATTACHMENT_LIMIT_BYTES);
      System.arraycopy(notice, 0, limited, ATTACHMENT_LIMIT_BYTES, notice.length);
      file = limited;
    }
    String name = attachment.filename().replaceAll("[^A-Za-z0-9._-]", "_");
    byte[] head =
        ("--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\"payload_json\"\r\n"
                + "Content-Type: application/json\r\n\r\n"
                + payload
                + "\r\n--"
                + boundary
                + "\r\nContent-Disposition: form-data; name=\"files[0]\"; filename=\""
                + name
                + "\"\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n")
            .getBytes(StandardCharsets.UTF_8);
    byte[] tail = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
    return builder
        .header("Content-Type", "multipart/form-data; boundary=" + boundary)
        .POST(HttpRequest.BodyPublishers.ofByteArrays(List.of(head, file, tail)))
        .build();
  }
}
