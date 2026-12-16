package kr.kimchimap.notification.config;

import java.net.URI;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** 웹훅 주소가 비어 있으면 해당 알림을 끈다. 주소 값은 오류 메시지에 넣지 않는다. */
@Component
public class NotificationSettings {
  private static final String DISCORD_PREFIX = "https://discord.com/api/webhooks/";
  private final Optional<URI> operationsWebhook;
  private final Optional<URI> errorWebhook;
  private final String version;
  private final String environmentName;

  public NotificationSettings(
      Environment environment,
      @Value("${app.notification.operations-webhook-url:}") String operations,
      @Value("${app.notification.error-webhook-url:}") String errors,
      @Value("${app.version:local}") String version) {
    boolean production = environment.matchesProfiles("prod");
    operationsWebhook = parse("DISCORD_OPS_WEBHOOK_URL", operations, production);
    errorWebhook = parse("DISCORD_ERROR_WEBHOOK_URL", errors, production);
    this.version = version.isBlank() ? "local" : version;
    environmentName = String.join(",", environment.getActiveProfiles());
  }

  public Optional<URI> operationsWebhook() {
    return operationsWebhook;
  }

  public Optional<URI> errorWebhook() {
    return errorWebhook;
  }

  public String version() {
    return version.length() > 12 ? version.substring(0, 12) : version;
  }

  public String environmentName() {
    return environmentName.isBlank() ? "local" : environmentName;
  }

  private static Optional<URI> parse(String name, String value, boolean production) {
    String trimmed = value == null ? "" : value.trim();
    if (trimmed.isEmpty()) return Optional.empty();
    URI uri;
    try {
      uri = URI.create(trimmed);
    } catch (IllegalArgumentException exception) {
      throw new IllegalStateException("웹훅 주소 형식이 잘못되었습니다: " + name);
    }
    boolean web = "https".equals(uri.getScheme()) || "http".equals(uri.getScheme());
    if (!web || uri.getHost() == null || uri.getUserInfo() != null || uri.getFragment() != null)
      throw new IllegalStateException("웹훅 주소 형식이 잘못되었습니다: " + name);
    if (production && !trimmed.startsWith(DISCORD_PREFIX))
      throw new IllegalStateException("운영 웹훅은 Discord 공식 HTTPS 주소여야 합니다: " + name);
    return Optional.of(uri);
  }
}
