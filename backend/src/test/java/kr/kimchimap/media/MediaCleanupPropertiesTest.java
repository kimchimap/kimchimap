package kr.kimchimap.media;

import static org.assertj.core.api.Assertions.*;

import java.time.Duration;
import java.util.Map;
import kr.kimchimap.media.config.MediaCleanupProperties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;

class MediaCleanupPropertiesTest {
  @Test
  void usesDocumentedDefaultsAndAcceptsOverrides() {
    var defaults = bind(Map.of());
    assertThat(defaults.batchSize()).isEqualTo(100);
    assertThat(defaults.temporaryRetention()).isEqualTo(Duration.ofHours(24));
    assertThat(defaults.orphanRetention()).isEqualTo(Duration.ofDays(7));
    assertThat(defaults.closedEvidenceRetention()).isEqualTo(Duration.ofDays(30));
    assertThat(defaults.withdrawnMemberRetention()).isEqualTo(Duration.ofDays(30));
    var changed =
        bind(
            Map.of(
                "app.media.cleanup.batch-size",
                "20",
                "app.media.cleanup.closed-evidence-retention",
                "P90D"));
    assertThat(changed.batchSize()).isEqualTo(20);
    assertThat(changed.closedEvidenceRetention()).isEqualTo(Duration.ofDays(90));
  }

  @Test
  void rejectsSettingsThatWouldDeleteImmediatelyOrWithoutLimit() {
    for (var invalid :
        new String[][] {
          {"batch-size", "0"},
          {"batch-size", "1001"},
          {"temporary-retention", "PT0S"},
          {"orphan-retention", "-P1D"},
          {"closed-evidence-retention", "PT0S"},
          {"withdrawn-member-retention", "-PT1H"}
        })
      assertThatThrownBy(() -> bind(Map.of("app.media.cleanup." + invalid[0], invalid[1])))
          .hasRootCauseInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void bindsRetentionFromEnvironmentVariableName() {
    var environment =
        new SystemEnvironmentPropertySource(
            StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME,
            Map.of("APP_MEDIA_CLEANUP_CLOSEDEVIDENCERETENTION", "P45D"));
    var settings =
        new Binder(ConfigurationPropertySources.from(environment))
            .bindOrCreate("app.media.cleanup", MediaCleanupProperties.class);
    assertThat(settings.closedEvidenceRetention()).isEqualTo(Duration.ofDays(45));
  }

  private static MediaCleanupProperties bind(Map<String, String> values) {
    return new Binder(new MapConfigurationPropertySource(values))
        .bindOrCreate("app.media.cleanup", MediaCleanupProperties.class);
  }
}
