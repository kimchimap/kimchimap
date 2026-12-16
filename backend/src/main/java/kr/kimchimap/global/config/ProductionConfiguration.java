package kr.kimchimap.global.config;

import java.net.URI;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;

@Configuration
@Profile("prod")
public class ProductionConfiguration {
  @Bean
  SmartInitializingSingleton requireProductionSettings(Environment environment) {
    return () -> {
      for (String property :
          new String[] {
            "APP_PASSWORD",
            "MIGRATOR_PASSWORD",
            "REDIS_PASSWORD",
            "JWT_PRIVATE_KEY_PATH",
            "JWT_KEY_ID",
            "KAKAO_CLIENT_ID",
            "KAKAO_CLIENT_SECRET",
            "MEDIA_ROOT",
            "TRUSTED_PROXY_PATTERN"
          }) {
        if (environment.getProperty(property, "").isBlank()) {
          throw new IllegalStateException("운영 필수 설정 누락: " + property);
        }
      }
      String proxies = environment.getProperty("TRUSTED_PROXY_PATTERN", "");
      if (proxies.contains("*") || proxies.contains("+") || proxies.contains("|"))
        throw new IllegalStateException("신뢰할 프록시는 주소 하나로 좁혀야 합니다.");
      URI origin = URI.create(environment.getRequiredProperty("PUBLIC_ORIGIN"));
      if (!"https".equals(origin.getScheme())
          || origin.getHost() == null
          || origin.getUserInfo() != null
          || origin.getQuery() != null
          || origin.getFragment() != null
          || !origin.getPath().isEmpty()) {
        throw new IllegalStateException("운영 공개 주소는 HTTPS origin이어야 합니다.");
      }
    };
  }
}
