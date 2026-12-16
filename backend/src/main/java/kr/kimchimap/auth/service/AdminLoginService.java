package kr.kimchimap.auth.service;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import kr.kimchimap.auth.dto.AdminChallenge;
import kr.kimchimap.auth.dto.AdminCredential;
import kr.kimchimap.auth.repository.AdminChallengeRepository;
import kr.kimchimap.auth.repository.AdminCredentialRepository;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.service.MemberService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminLoginService {
  /** 처음 연결할 때만 otpSecret과 otpUri가 있다. */
  public record PasswordAccepted(String challenge, String otpSecret, String otpUri) {
    @Override
    public String toString() {
      return "PasswordAccepted[비공개]";
    }
  }

  private static final String ISSUER = "국산김치맵";
  private static final Duration CHALLENGE_LIFETIME = Duration.ofMinutes(5);
  private static final Duration ATTEMPT_WINDOW = Duration.ofMinutes(15);
  private static final int ATTEMPTS_PER_CLIENT = 30;
  private static final int ATTEMPTS_PER_ACCOUNT = 10;
  private final MemberService members;
  private final AdminAccountService accounts;
  private final AdminCredentialRepository credentials;
  private final AdminChallengeRepository challenges;
  private final OtpSecretCipher cipher;
  private final SessionService sessions;
  private final Clock clock;

  public AdminLoginService(
      MemberService members,
      AdminAccountService accounts,
      AdminCredentialRepository credentials,
      AdminChallengeRepository challenges,
      OtpSecretCipher cipher,
      SessionService sessions,
      Clock clock) {
    this.members = members;
    this.accounts = accounts;
    this.credentials = credentials;
    this.challenges = challenges;
    this.cipher = cipher;
    this.sessions = sessions;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public PasswordAccepted verifyPassword(String loginId, String password, String clientAddress) {
    limit("client:" + clientAddress, ATTEMPTS_PER_CLIENT);
    String attempts = "password:" + loginId;
    limit(attempts, ATTEMPTS_PER_ACCOUNT);
    var member = members.findAdministrator(loginId).filter(m -> m.status().equals("ACTIVE"));
    var credential = member.map(MemberIdentity::id).flatMap(credentials::find);
    if (!accounts.passwordMatches(
        password, credential.map(AdminCredential::passwordHash).orElse(null)))
      throw new ApiException(HttpStatus.UNAUTHORIZED, "ADMIN_LOGIN_INVALID", "아이디나 비밀번호가 맞지 않습니다.");
    challenges.clearAttempts(TokenSecrets.hash(attempts));
    return challenge(member.orElseThrow(), loginId, credential.orElseThrow());
  }

  private PasswordAccepted challenge(
      MemberIdentity member, String loginId, AdminCredential credential) {
    byte[] secret = credential.otpLinked() ? null : OneTimePassword.newSecret();
    byte[] encrypted = secret == null ? null : cipher.encrypt(member.id(), secret);
    String token = TokenSecrets.generate();
    challenges.save(
        TokenSecrets.hash(token),
        new AdminChallenge(member.id(), member.securityVersion(), encrypted),
        CHALLENGE_LIFETIME);
    if (secret == null) return new PasswordAccepted(token, null, null);
    String text = OneTimePassword.base32(secret);
    String uri =
        "otpauth://totp/%s:%s?secret=%s&issuer=%s"
            .formatted(encode(ISSUER), encode(loginId), text, encode(ISSUER));
    return new PasswordAccepted(token, text, uri);
  }

  @Transactional
  public SessionService.Issued verifyCode(String token, String code, String clientAddress) {
    limit("client:" + clientAddress, ATTEMPTS_PER_CLIENT);
    String hash = TokenSecrets.hash(token);
    var challenge = challenges.find(hash).orElseThrow(AdminLoginService::expired);
    var member = members.requireActive(challenge.memberId());
    if (member.securityVersion() != challenge.securityVersion()) throw expired();
    String attempts = "code:" + member.id();
    limit(attempts, ATTEMPTS_PER_ACCOUNT);
    boolean linking = challenge.newOtpSecret() != null;
    byte[] secret =
        linking
            ? challenge.newOtpSecret()
            : credentials
                .find(member.id())
                .map(AdminCredential::otpSecret)
                .orElseThrow(AdminLoginService::expired);
    long step =
        OneTimePassword.matchingStep(cipher.decrypt(member.id(), secret), code, clock.instant())
            .orElseThrow(AdminLoginService::wrongCode);
    if (linking) {
      if (!credentials.linkOtp(member.id(), secret, step)) throw expired();
    } else if (!credentials.useStep(member.id(), step)) {
      throw wrongCode();
    }
    var issued = sessions.createAdministrator(member);
    challenges.delete(hash);
    challenges.clearAttempts(TokenSecrets.hash(attempts));
    return issued;
  }

  private void limit(String subject, int maximum) {
    if (challenges.countAttempt(TokenSecrets.hash(subject), ATTEMPT_WINDOW) > maximum)
      throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS, "ADMIN_LOGIN_LIMITED", "로그인 시도가 많습니다. 15분 뒤에 다시 시도해 주세요.");
  }

  private static String encode(String value) {
    return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
  }

  private static ApiException expired() {
    return new ApiException(
        HttpStatus.UNAUTHORIZED, "ADMIN_LOGIN_EXPIRED", "시간이 지나 처음부터 다시 로그인해야 합니다.");
  }

  private static ApiException wrongCode() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "ADMIN_CODE_INVALID", "인증번호가 맞지 않습니다.");
  }
}
