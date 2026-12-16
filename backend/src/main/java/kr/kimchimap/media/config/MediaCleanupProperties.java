package kr.kimchimap.media.config;

import java.time.Duration;
import java.util.stream.Stream;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("app.media.cleanup")
public record MediaCleanupProperties(
    @DefaultValue("100") int batchSize,
    @DefaultValue("PT24H") Duration temporaryRetention,
    @DefaultValue("P7D") Duration orphanRetention,
    @DefaultValue("P30D") Duration closedEvidenceRetention,
    @DefaultValue("P30D") Duration withdrawnMemberRetention) {
  public MediaCleanupProperties {
    // 0 이하 값은 방금 올린 사진과 검토 중인 증빙을 즉시 지우므로 시작을 거부한다.
    if (batchSize < 1
        || batchSize > 1000
        || Stream.of(
                temporaryRetention,
                orphanRetention,
                closedEvidenceRetention,
                withdrawnMemberRetention)
            .anyMatch(retention -> retention.isZero() || retention.isNegative()))
      throw new IllegalArgumentException("사진 정리 묶음 크기는 1~1000, 보존 기간은 0보다 커야 합니다.");
  }
}
