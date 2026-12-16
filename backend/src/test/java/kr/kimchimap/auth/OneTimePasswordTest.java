package kr.kimchimap.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import kr.kimchimap.auth.service.OneTimePassword;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class OneTimePasswordTest {
  private static final byte[] RFC_SECRET =
      "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

  // RFC 6238 부록 B의 SHA-1 예시에서 마지막 여섯 자리.
  @ParameterizedTest
  @CsvSource({
    "59,287082",
    "1111111109,081804",
    "1111111111,050471",
    "1234567890,005924",
    "2000000000,279037",
    "20000000000,353130"
  })
  void matchesPublishedVectors(long seconds, String code) {
    assertThat(OneTimePassword.code(RFC_SECRET, seconds / 30)).isEqualTo(code);
    assertThat(
            OneTimePassword.matchingStep(RFC_SECRET, code, Instant.ofEpochSecond(seconds))
                .getAsLong())
        .isEqualTo(seconds / 30);
  }

  @Test
  void acceptsOnlyNeighbouringStepsAndSixDigits() {
    var now = Instant.ofEpochSecond(1_234_567_890);
    long step = now.getEpochSecond() / 30;
    for (long near = step - 1; near <= step + 1; near++)
      assertThat(
              OneTimePassword.matchingStep(RFC_SECRET, OneTimePassword.code(RFC_SECRET, near), now))
          .hasValue(near);
    for (long far : new long[] {step - 2, step + 2})
      assertThat(
              OneTimePassword.matchingStep(RFC_SECRET, OneTimePassword.code(RFC_SECRET, far), now))
          .isEmpty();
    for (String invalid : new String[] {null, "", "5924", "0059240", "00592a"})
      assertThat(OneTimePassword.matchingStep(RFC_SECRET, invalid, now)).isEmpty();
  }

  @Test
  void encodesSecretForAuthenticatorApps() {
    assertThat(OneTimePassword.base32(RFC_SECRET)).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    assertThat(OneTimePassword.base32("fo".getBytes(StandardCharsets.US_ASCII))).isEqualTo("MZXQ");
    assertThat(OneTimePassword.newSecret()).hasSize(20).isNotEqualTo(OneTimePassword.newSecret());
  }
}
