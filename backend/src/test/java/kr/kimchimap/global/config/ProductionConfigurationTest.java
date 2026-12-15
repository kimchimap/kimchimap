package kr.kimchimap.global.config;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class ProductionConfigurationTest {
  @Test
  void missingSecretsPreventProductionStartup() {
    var config = new ProductionConfiguration();
    var check = config.requireProductionSettings(new MockEnvironment());
    assertThatThrownBy(check::afterSingletonsInstantiated)
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("운영 필수 설정 누락");
  }

  @Test
  void wideProxyTrustPreventsProductionStartup() {
    var environment = new MockEnvironment();
    for (String name :
        new String[] {
          "APP_PASSWORD",
          "MIGRATOR_PASSWORD",
          "REDIS_PASSWORD",
          "JWT_PRIVATE_KEY_PATH",
          "JWT_KEY_ID",
          "KAKAO_CLIENT_ID",
          "KAKAO_CLIENT_SECRET",
          "MEDIA_ROOT"
        }) environment.setProperty(name, "synthetic");
    environment.setProperty("PUBLIC_ORIGIN", "https://kimchimap.example");
    var config = new ProductionConfiguration();
    environment.setProperty("TRUSTED_PROXY_PATTERN", "10\\.\\d+\\.\\d+\\.\\d+");
    assertThatThrownBy(config.requireProductionSettings(environment)::afterSingletonsInstantiated)
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("프록시");
    environment.setProperty("TRUSTED_PROXY_PATTERN", "10\\.250\\.77\\.2");
    assertThatCode(config.requireProductionSettings(environment)::afterSingletonsInstantiated)
        .doesNotThrowAnyException();
  }
}
