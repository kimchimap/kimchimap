package kr.kimchimap.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import kr.kimchimap.auth.service.OneTimePassword;
import kr.kimchimap.auth.service.OtpSecretCipher;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class OtpSecretCipherTest {
  private final MockEnvironment test = new MockEnvironment();
  private final OtpSecretCipher cipher = new OtpSecretCipher(test, "k".repeat(32));
  private final UUID member = UUID.randomUUID();
  private final byte[] secret = OneTimePassword.newSecret();

  @Test
  void restoresOnlyWithSameKeyAndMember() {
    byte[] stored = cipher.encrypt(member, secret);
    assertThat(stored).isNotEqualTo(cipher.encrypt(member, secret));
    assertThat(new OtpSecretCipher(test, "k".repeat(32)).decrypt(member, stored)).isEqualTo(secret);
    assertThatThrownBy(() -> cipher.decrypt(UUID.randomUUID(), stored))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> new OtpSecretCipher(test, "x".repeat(32)).decrypt(member, stored))
        .isInstanceOf(IllegalStateException.class);
  }

  @Test
  void productionRequiresStrongKey() {
    var production = new MockEnvironment();
    production.setActiveProfiles("prod");
    assertThatThrownBy(() -> new OtpSecretCipher(production, ""))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> new OtpSecretCipher(test, "short"))
        .isInstanceOf(IllegalStateException.class);
  }
}
