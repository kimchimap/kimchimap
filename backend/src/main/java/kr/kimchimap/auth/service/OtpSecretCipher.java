package kr.kimchimap.auth.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Service;

/** DB가 새어 나가도 인증번호를 만들 수 없도록 OTP 비밀을 서버 키로 암호화한다. */
@Service
public class OtpSecretCipher {
  private static final int NONCE_BYTES = 12;
  private static final int TAG_BITS = 128;
  private final SecureRandom random = new SecureRandom();
  private final SecretKeySpec key;

  public OtpSecretCipher(Environment environment, @Value("${app.auth.otp-key:}") String secret) {
    byte[] source = secret.getBytes(StandardCharsets.UTF_8);
    if (secret.isBlank()) {
      if (environment.matchesProfiles("prod"))
        throw new IllegalStateException("운영 OTP 암호화 키가 필요합니다.");
      source = new byte[32];
      random.nextBytes(source);
    } else if (source.length < 32) {
      throw new IllegalStateException("OTP 암호화 키는 32바이트 이상이어야 합니다.");
    }
    try {
      key = new SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(source), "AES");
    } catch (GeneralSecurityException exception) {
      throw new IllegalStateException("필수 해시 알고리즘을 사용할 수 없습니다.", exception);
    }
  }

  public byte[] encrypt(UUID member, byte[] secret) {
    byte[] nonce = new byte[NONCE_BYTES];
    random.nextBytes(nonce);
    byte[] encrypted = run(Cipher.ENCRYPT_MODE, member, nonce, secret);
    return ByteBuffer.allocate(nonce.length + encrypted.length).put(nonce).put(encrypted).array();
  }

  public byte[] decrypt(UUID member, byte[] stored) {
    var buffer = ByteBuffer.wrap(stored);
    byte[] nonce = new byte[NONCE_BYTES];
    buffer.get(nonce);
    byte[] encrypted = new byte[buffer.remaining()];
    buffer.get(encrypted);
    return run(Cipher.DECRYPT_MODE, member, nonce, encrypted);
  }

  private byte[] run(int mode, UUID member, byte[] nonce, byte[] input) {
    try {
      var cipher = Cipher.getInstance("AES/GCM/NoPadding");
      cipher.init(mode, key, new GCMParameterSpec(TAG_BITS, nonce));
      cipher.updateAAD(member.toString().getBytes(StandardCharsets.UTF_8));
      return cipher.doFinal(input);
    } catch (GeneralSecurityException exception) {
      throw new IllegalStateException(
          "OTP 비밀을 처리하지 못했습니다. 암호화 키가 바뀌었다면 OTP 연결을 지우고 다시 연결하세요.", exception);
    }
  }
}
