package kr.kimchimap.notification.config;

import kr.kimchimap.notification.client.DiscordWebhookClient;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class NotificationConfiguration {
  @Bean
  DiscordWebhookClient discordWebhookClient() {
    return new DiscordWebhookClient();
  }
}
