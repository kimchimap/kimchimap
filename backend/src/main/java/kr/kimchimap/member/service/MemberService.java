package kr.kimchimap.member.service;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.dto.MemberProfile;
import kr.kimchimap.member.repository.MemberRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MemberService {
  private static final Pattern NICKNAME = Pattern.compile("[가-힣A-Za-z0-9_]{2,12}");
  private static final List<String> RESERVED = List.of("관리자", "운영자", "admin", "국산김치맵");
  private final MemberRepository repository;
  private final ApplicationEventPublisher events;

  public MemberService(MemberRepository repository, ApplicationEventPublisher events) {
    this.repository = repository;
    this.events = events;
  }

  @Transactional
  public MemberIdentity loginWithVerifiedKakaoSubject(String subject) {
    if (subject == null || subject.isBlank() || subject.length() > 200)
      throw new IllegalArgumentException("유효한 공급자 식별자가 필요합니다.");
    // 가입은 닉네임을 정할 때 끝나므로, 처음 로그인한 것만으로는 가입을 알리지 않는다.
    return active(repository.findOrCreate(subject).member());
  }

  @Transactional(readOnly = true)
  public MemberProfile profile(UUID id) {
    return repository.findProfile(id).orElseThrow(MemberService::unavailable);
  }

  /** 닉네임을 처음 정하면 가입이 끝난다. 사진 번호는 본인 프로필 사진인지 확인한 것만 넘긴다. */
  @Transactional
  public MemberProfile saveProfile(
      UUID id, String nickname, UUID avatarMediaId, boolean administrator) {
    String name = nickname == null ? "" : nickname.strip();
    if (!NICKNAME.matcher(name).matches())
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "NICKNAME_INVALID", "닉네임은 2~12자로 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있습니다.");
    String lowered = name.toLowerCase(Locale.ROOT);
    if (!administrator && RESERVED.stream().anyMatch(lowered::contains))
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "NICKNAME_RESERVED", "운영자로 보일 수 있는 닉네임은 쓸 수 없습니다.");
    var state = repository.lockProfile(id).orElseThrow(MemberService::unavailable);
    try {
      repository.saveProfile(id, name, avatarMediaId);
    } catch (DuplicateKeyException exception) {
      throw new ApiException(HttpStatus.CONFLICT, "NICKNAME_TAKEN", "이미 쓰고 있는 닉네임입니다.");
    }
    if (!state.completed() && state.provider().equals("KAKAO"))
      events.publishEvent(new MemberChange(MemberChange.Kind.JOINED, id));
    return new MemberProfile(name, avatarMediaId);
  }

  @Transactional
  public MemberIdentity createAdministrator(String loginId, String actor) {
    if (loginId == null || !loginId.matches("[a-z0-9][a-z0-9._-]{3,39}"))
      throw new IllegalArgumentException("관리자 아이디는 영문 소문자, 숫자, 점, 밑줄, 붙임표로 4~40자여야 합니다.");
    return repository
        .createAdministrator(loginId, actor)
        .orElseThrow(() -> new IllegalArgumentException("이미 있는 관리자 아이디입니다."));
  }

  @Transactional(readOnly = true)
  public Optional<MemberIdentity> findAdministrator(String loginId) {
    return repository.findAdministrator(loginId);
  }

  @Transactional(readOnly = true)
  public long countExcludingWithdrawn() {
    return repository.countExcludingWithdrawn();
  }

  @Transactional(readOnly = true)
  public MemberIdentity requireActive(UUID id) {
    return active(repository.find(id).orElseThrow(MemberService::unavailable));
  }

  @Transactional
  public void changeSecurity(UUID id, String role, String status, String reason, String actor) {
    if (!Set.of("USER", "ADMIN").contains(role)
        || !Set.of("ACTIVE", "SUSPENDED", "WITHDRAWN").contains(status)
        || reason == null
        || reason.isBlank()
        || actor == null
        || actor.isBlank()) throw new IllegalArgumentException("권한 변경의 상태·실행자·사유가 필요합니다.");
    boolean joined = repository.changeSecurity(id, role, status, reason, actor);
    // 가입을 마치지 않고 나간 계정은 회원 수에 든 적이 없으므로 탈퇴로 알리지 않는다.
    if (status.equals("WITHDRAWN") && joined)
      events.publishEvent(new MemberChange(MemberChange.Kind.WITHDRAWN, id));
  }

  private MemberIdentity active(MemberIdentity member) {
    if (!member.status().equals("ACTIVE")) throw unavailable();
    return member;
  }

  private static ApiException unavailable() {
    return new ApiException(
        HttpStatus.UNAUTHORIZED, "MEMBER_UNAVAILABLE", "이 계정으로 서비스를 이용할 수 없습니다.");
  }
}
