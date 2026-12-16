package kr.kimchimap.auth.service;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import kr.kimchimap.auth.repository.AdminCredentialRepository;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.service.MemberService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 서버 명령으로만 부르는 관리자 계정 관리. HTTP로 여는 경로는 없다. */
@Service
public class AdminAccountService {
  private static final int MINIMUM_PASSWORD_LENGTH = 12;
  private static final int BCRYPT_LIMIT_BYTES = 72;
  private static final int STRENGTH = 12;
  private final MemberService members;
  private final AdminCredentialRepository credentials;
  private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder(STRENGTH);
  private final String absentAccountHash = passwords.encode(UUID.randomUUID().toString());

  public AdminAccountService(MemberService members, AdminCredentialRepository credentials) {
    this.members = members;
    this.credentials = credentials;
  }

  @Transactional
  public UUID create(String loginId, String password, String actor) {
    String hash = encode(password);
    var member = members.createAdministrator(loginId, actor);
    credentials.create(member.id(), hash);
    return member.id();
  }

  @Transactional
  public void changePassword(String loginId, String password, String actor) {
    String hash = encode(password);
    var member = require(loginId);
    credentials.changePassword(member.id(), hash);
    members.changeSecurity(member.id(), "ADMIN", member.status(), "관리자 비밀번호 변경", actor);
  }

  @Transactional
  public void unlinkOtp(String loginId, String actor) {
    var member = require(loginId);
    credentials.unlinkOtp(member.id());
    members.changeSecurity(member.id(), "ADMIN", member.status(), "관리자 OTP 연결 해제", actor);
  }

  @Transactional
  public void suspend(String loginId, String actor) {
    members.changeSecurity(require(loginId).id(), "ADMIN", "SUSPENDED", "관리자 계정 정지", actor);
  }

  @Transactional
  public void activate(String loginId, String actor) {
    members.changeSecurity(require(loginId).id(), "ADMIN", "ACTIVE", "관리자 계정 정지 해제", actor);
  }

  /** 없는 계정도 같은 시간이 걸리게 비교해 아이디가 있는지 드러내지 않는다. */
  boolean passwordMatches(String password, String hash) {
    return passwords.matches(password, hash == null ? absentAccountHash : hash) && hash != null;
  }

  private MemberIdentity require(String loginId) {
    return members
        .findAdministrator(loginId)
        .orElseThrow(() -> new IllegalArgumentException("관리자 계정을 찾을 수 없습니다."));
  }

  private String encode(String password) {
    if (password == null
        || password.length() < MINIMUM_PASSWORD_LENGTH
        || password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_LIMIT_BYTES)
      throw new IllegalArgumentException("관리자 비밀번호는 12자 이상, 72바이트 이하여야 합니다.");
    return passwords.encode(password);
  }
}
