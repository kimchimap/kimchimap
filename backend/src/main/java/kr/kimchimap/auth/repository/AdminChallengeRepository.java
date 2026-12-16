package kr.kimchimap.auth.repository;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.auth.dto.AdminChallenge;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Repository;

@Repository
public class AdminChallengeRepository {
  private static final String CHALLENGE = "km:{auth}:admin-challenge:";
  private static final String ATTEMPTS = "km:{auth}:admin-attempts:";
  private static final DefaultRedisScript<Long> COUNT =
      new DefaultRedisScript<>(
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end return n",
          Long.class);
  private final StringRedisTemplate redis;

  public AdminChallengeRepository(StringRedisTemplate redis) {
    this.redis = redis;
  }

  public void save(String hash, AdminChallenge challenge, Duration lifetime) {
    String secret =
        challenge.newOtpSecret() == null
            ? ""
            : Base64.getEncoder().encodeToString(challenge.newOtpSecret());
    redis
        .opsForValue()
        .set(
            CHALLENGE + hash,
            challenge.memberId() + "|" + challenge.securityVersion() + "|" + secret,
            lifetime);
  }

  public Optional<AdminChallenge> find(String hash) {
    String value = redis.opsForValue().get(CHALLENGE + hash);
    if (value == null) return Optional.empty();
    String[] fields = value.split("\\|", -1);
    return Optional.of(
        new AdminChallenge(
            UUID.fromString(fields[0]),
            Long.parseLong(fields[1]),
            fields[2].isEmpty() ? null : Base64.getDecoder().decode(fields[2])));
  }

  public void delete(String hash) {
    redis.delete(CHALLENGE + hash);
  }

  public long countAttempt(String subjectHash, Duration window) {
    Long count =
        redis.execute(COUNT, List.of(ATTEMPTS + subjectHash), Long.toString(window.toMillis()));
    if (count == null) throw new IllegalStateException("로그인 시도 횟수를 확인하지 못했습니다.");
    return count;
  }

  public void clearAttempts(String subjectHash) {
    redis.delete(ATTEMPTS + subjectHash);
  }
}
