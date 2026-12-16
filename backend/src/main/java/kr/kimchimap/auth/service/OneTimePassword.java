package kr.kimchimap.auth.service;

import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Locale;
import java.util.OptionalLong;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Google OTP가 쓰는 RFC 6238 시간 기반 인증번호(HMAC-SHA1, 30초, 6자리). */
public final class OneTimePassword {
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  private static final int STEP_SECONDS = 30;

  private OneTimePassword() {}

  public static byte[] newSecret() {
    byte[] secret = new byte[20];
    RANDOM.nextBytes(secret);
    return secret;
  }

  /** 휴대전화 시계가 조금 어긋나도 되도록 앞뒤 한 구간까지 받고, 맞은 구간을 돌려준다. */
  public static OptionalLong matchingStep(byte[] secret, String code, Instant now) {
    if (code == null || !code.matches("[0-9]{6}")) return OptionalLong.empty();
    long current = Math.floorDiv(now.getEpochSecond(), STEP_SECONDS);
    OptionalLong match = OptionalLong.empty();
    for (long step = current - 1; step <= current + 1; step++)
      if (MessageDigest.isEqual(code.getBytes(), code(secret, step).getBytes()))
        match = OptionalLong.of(step);
    return match;
  }

  public static String code(byte[] secret, long step) {
    try {
      var mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(secret, "HmacSHA1"));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
      int offset = hash[hash.length - 1] & 0x0f;
      int value = ByteBuffer.wrap(hash, offset, Integer.BYTES).getInt() & 0x7fffffff;
      return String.format(Locale.ROOT, "%06d", value % 1_000_000);
    } catch (GeneralSecurityException exception) {
      throw new IllegalStateException("필수 인증번호 알고리즘을 사용할 수 없습니다.", exception);
    }
  }

  public static String base32(byte[] secret) {
    var text = new StringBuilder();
    int buffer = 0;
    int bits = 0;
    for (byte value : secret) {
      buffer = buffer << 8 | value & 0xff;
      bits += 8;
      while (bits >= 5) {
        bits -= 5;
        text.append(BASE32.charAt(buffer >> bits & 31));
      }
    }
    if (bits > 0) text.append(BASE32.charAt(buffer << 5 - bits & 31));
    return text.toString();
  }
}
