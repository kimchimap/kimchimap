package kr.kimchimap.member.service;

import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.repository.MemberRepository;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MemberService {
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
    var registration = repository.findOrCreate(subject);
    if (registration.created())
      events.publishEvent(new MemberChange(MemberChange.Kind.JOINED, registration.member().id()));
    return active(registration.member());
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
    repository.changeSecurity(id, role, status, reason, actor);
    if (status.equals("WITHDRAWN"))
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
