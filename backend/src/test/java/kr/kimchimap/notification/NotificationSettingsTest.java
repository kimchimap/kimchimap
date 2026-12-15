package kr.kimchimap.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import kr.kimchimap.notification.config.NotificationSettings;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class NotificationSettingsTest {
  private static final String OFFICIAL = "https://discord.com/api/" + "webhooks/1/synthetic";

  @Test
  void blankAddressesTurnNotificationsOff() {
    var settings = new NotificationSettings(new MockEnvironment(), "", "  ", "");
    assertThat(settings.operationsWebhook()).isEmpty();
    assertThat(settings.errorWebhook()).isEmpty();
    assertThat(settings.version()).isEqualTo("local");
  }

  @Test
  void productionAcceptsOnlyOfficialDiscordAddressesWithoutEchoingThem() {
    var production = new MockEnvironment();
    production.setActiveProfiles("prod");
    var settings =
        new NotificationSettings(
            production, OFFICIAL, OFFICIAL, "0123456789abcdef0123456789abcdef01234567");
    assertThat(settings.operationsWebhook()).isPresent();
    assertThat(settings.version()).isEqualTo("0123456789ab");
    for (String rejected :
        new String[] {
          "http://discord.com/api/webhooks/1/synthetic",
          "https://discord.com.example.invalid/api/webhooks/1/synthetic",
          "https://example.invalid/api/webhooks/1/synthetic"
        }) {
      assertThatThrownBy(() -> new NotificationSettings(production, rejected, "", "v"))
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("DISCORD_OPS_WEBHOOK_URL")
          .hasMessageNotContaining("synthetic");
    }
    assertThatThrownBy(() -> new NotificationSettings(new MockEnvironment(), "", "ftp://x/y", "v"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("DISCORD_ERROR_WEBHOOK_URL");
  }
}
