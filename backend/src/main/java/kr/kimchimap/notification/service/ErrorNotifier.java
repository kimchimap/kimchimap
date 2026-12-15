package kr.kimchimap.notification.service;

import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import kr.kimchimap.notification.client.DiscordWebhookClient;
import kr.kimchimap.notification.config.NotificationSettings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

/**
 * 오류 원문을 비공개 Discord 에러 채널로 보낸다. 요청 흐름을 막지 않도록 제한된 큐와 전용 스레드를 쓰고, 같은 오류는 일정 시간 동안 한 번만 보낸 뒤 반복 횟수를
 * 묶어 알린다.
 */
@Service
public class ErrorNotifier {
  static final int INLINE_LIMIT = 1900;
  private static final int TRACKED_FINGERPRINTS = 200;
  private static final DateTimeFormatter TIME =
      DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss 'KST'").withZone(ZoneId.of("Asia/Seoul"));
  private static final DateTimeFormatter FILE_TIME =
      DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneId.of("Asia/Seoul"));
  private static final Logger log = LoggerFactory.getLogger(ErrorNotifier.class);

  private record Queued(ErrorReport report, int repeatedBefore) {}

  private static final class Window {
    final Instant startedAt;
    final String title;
    int suppressed;

    Window(Instant startedAt, String title) {
      this.startedAt = startedAt;
      this.title = title;
    }
  }

  private final DiscordWebhookClient client;
  private final URI webhook;
  private final String version;
  private final String environmentName;
  private final Clock clock;
  private final Duration window;
  private final BlockingQueue<Queued> queue;
  private final Map<String, Window> windows = new HashMap<>();
  private final AtomicLong dropped = new AtomicLong();
  private final Thread worker;
  private volatile boolean running = true;

  @Autowired
  public ErrorNotifier(DiscordWebhookClient client, NotificationSettings settings, Clock clock) {
    this(
        client,
        settings.errorWebhook().orElse(null),
        settings.version(),
        settings.environmentName(),
        clock,
        Duration.ofMinutes(5),
        100);
  }

  ErrorNotifier(
      DiscordWebhookClient client,
      URI webhook,
      String version,
      String environmentName,
      Clock clock,
      Duration window,
      int capacity) {
    this.client = client;
    this.webhook = webhook;
    this.version = version;
    this.environmentName = environmentName;
    this.clock = clock;
    this.window = window;
    queue = new ArrayBlockingQueue<>(capacity);
    if (webhook == null) {
      worker = null;
      return;
    }
    worker = new Thread(this::drain, "error-notifier");
    worker.setDaemon(true);
    worker.start();
  }

  public boolean enabled() {
    return webhook != null;
  }

  /** 알림 전송 스레드에서 난 오류는 다시 알림으로 돌아오지 않게 호출자가 걸러 낸다. */
  public boolean isWorkerThread() {
    return Thread.currentThread() == worker;
  }

  /** 호출 스레드를 막지 않는다. 억제하거나 큐가 가득 차 버리면 false를 돌려준다. */
  public boolean report(ErrorReport report) {
    if (!enabled() || !running || isWorkerThread()) return false;
    int repeatedBefore;
    synchronized (windows) {
      String fingerprint = fingerprint(report);
      Instant now = clock.instant();
      Window current = windows.get(fingerprint);
      if (current != null && now.isBefore(current.startedAt.plus(window))) {
        current.suppressed++;
        return false;
      }
      repeatedBefore = current == null ? 0 : current.suppressed;
      if (windows.size() >= TRACKED_FINGERPRINTS) {
        windows.values().removeIf(w -> !now.isBefore(w.startedAt.plus(window)));
        if (windows.size() >= TRACKED_FINGERPRINTS) windows.clear();
      }
      windows.put(fingerprint, new Window(now, title(report)));
    }
    if (queue.offer(new Queued(report, repeatedBefore))) return true;
    dropped.incrementAndGet();
    return false;
  }

  @PreDestroy
  void stop() {
    running = false;
    if (worker != null) worker.interrupt();
  }

  private void drain() {
    while (running) {
      try {
        Queued next = queue.poll(pollMillis(), TimeUnit.MILLISECONDS);
        if (next != null) deliver(next);
        flushExpiredRepeats();
      } catch (InterruptedException exception) {
        Thread.currentThread().interrupt();
        return;
      } catch (RuntimeException exception) {
        // 알림 자체의 실패는 경고로만 남기고 에러 알림으로 되돌리지 않는다.
        log.warn("에러 알림 처리 실패: type={}", exception.getClass().getSimpleName());
      }
    }
  }

  private long pollMillis() {
    // 묶어 둔 반복 횟수를 제때 알리도록 한가할 때도 짧게 깨어난다.
    return Math.max(50, Math.min(window.toMillis(), 1_000));
  }

  private void flushExpiredRepeats() {
    List<String> summaries = new ArrayList<>();
    synchronized (windows) {
      Instant now = clock.instant();
      var iterator = windows.values().iterator();
      while (iterator.hasNext()) {
        Window current = iterator.next();
        if (now.isBefore(current.startedAt.plus(window))) continue;
        if (current.suppressed > 0)
          summaries.add(
              "**[오류 반복] 국산김치맵 "
                  + environmentName
                  + "**\n같은 오류가 "
                  + minutes()
                  + " 동안 "
                  + current.suppressed
                  + "회 더 발생했습니다.\n"
                  + current.title);
        iterator.remove();
      }
    }
    for (String summary : summaries) client.send(webhook, limit(summary), null);
  }

  private String minutes() {
    return window.toMinutes() > 0 ? window.toMinutes() + "분" : window.toMillis() + "ms";
  }

  private void deliver(Queued queued) {
    ErrorReport report = queued.report();
    StringBuilder head = new StringBuilder();
    head.append("**[오류] 국산김치맵 ").append(environmentName).append("**\n");
    head.append("시각: ").append(TIME.format(report.occurredAt())).append('\n');
    if (report.requestMethod() != null && report.requestPath() != null)
      head.append("요청: ")
          .append(report.requestMethod())
          .append(' ')
          .append(SecretRedactor.redact(report.requestPath()))
          .append('\n');
    if (report.traceId() != null) head.append("추적 ID: ").append(report.traceId()).append('\n');
    head.append("버전: ").append(version).append('\n');
    head.append("위치: ").append(report.source()).append('\n');
    if (queued.repeatedBefore() > 0)
      head.append("직전 ")
          .append(minutes())
          .append(" 동안 같은 오류 ")
          .append(queued.repeatedBefore())
          .append("회를 묶었습니다.\n");
    long lost = dropped.getAndSet(0);
    if (lost > 0) head.append("알림 큐가 가득 차 ").append(lost).append("건을 버렸습니다.\n");
    String message = SecretRedactor.redact(report.message() == null ? "" : report.message());
    String stack = SecretRedactor.redact(report.stackTrace());
    String body = stack == null || stack.isBlank() ? "" : stack.strip();
    String inline =
        head
            + "메시지: "
            + message
            + (body.isEmpty() ? "" : "\n```\n" + body.replace("```", "'''") + "\n```");
    if (inline.length() <= INLINE_LIMIT) {
      client.send(webhook, inline, null);
      return;
    }
    String shortMessage = message.length() > 300 ? message.substring(0, 300) + "…" : message;
    String content = limit(head + "메시지: " + shortMessage + "\n원문 전체는 첨부 파일에 있습니다.");
    String suffix =
        report.traceId() != null && report.traceId().length() >= 8
            ? "-" + report.traceId().substring(0, 8)
            : "";
    String file =
        head.toString().replace("**", "")
            + "메시지: "
            + message
            + "\n\n"
            + (body.isEmpty() ? "(스택 트레이스 없음)" : body)
            + "\n";
    client.send(
        webhook,
        content,
        new DiscordWebhookClient.Attachment(
            "error-" + FILE_TIME.format(report.occurredAt()) + suffix + ".txt", file));
  }

  private static String limit(String text) {
    return text.length() <= INLINE_LIMIT ? text : text.substring(0, INLINE_LIMIT) + "…";
  }

  private static String title(ErrorReport report) {
    String text = SecretRedactor.redact(firstLine(report));
    return text.length() > 300 ? text.substring(0, 300) + "…" : text;
  }

  private static String firstLine(ErrorReport report) {
    if (report.stackTrace() != null && !report.stackTrace().isBlank())
      return report.stackTrace().strip().lines().findFirst().orElse("");
    return report.source() + ": " + report.message();
  }

  /** 예외 종류와 위쪽 호출 위치가 같으면 같은 오류로 본다. 메시지의 숫자·식별자 차이는 무시한다. */
  static String fingerprint(ErrorReport report) {
    if (report.stackTrace() == null || report.stackTrace().isBlank())
      return report.source() + "|" + normalize(report.message());
    StringBuilder key = new StringBuilder();
    int frames = 0;
    for (String line : report.stackTrace().strip().lines().toList()) {
      String trimmed = line.strip();
      if (key.isEmpty()) {
        int colon = trimmed.indexOf(':');
        key.append(colon > 0 ? trimmed.substring(0, colon) : trimmed);
      } else if (trimmed.startsWith("at ")) {
        key.append('|').append(trimmed);
        if (++frames == 5) break;
      }
    }
    return key.toString();
  }

  private static String normalize(String message) {
    return message == null
        ? ""
        : message.replaceAll("[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}", "#").replaceAll("\\d+", "#");
  }
}
