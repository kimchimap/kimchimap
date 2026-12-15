package kr.kimchimap.member.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.UUID;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.dto.MemberRegistration;
import kr.kimchimap.member.repository.MemberRepository;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

class MemberServiceTest {
  private final MemberRepository repository = mock(MemberRepository.class);
  private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
  private final MemberService service = new MemberService(repository, events);
  private final MemberIdentity member = new MemberIdentity(UUID.randomUUID(), "USER", "ACTIVE", 0);

  @Test
  void onlyNewRegistrationAnnouncesJoin() {
    when(repository.findOrCreate("subject"))
        .thenReturn(new MemberRegistration(member, true), new MemberRegistration(member, false));
    assertThat(service.loginWithVerifiedKakaoSubject("subject")).isEqualTo(member);
    verify(events).publishEvent(new MemberChange(MemberChange.Kind.JOINED, member.id()));
    assertThat(service.loginWithVerifiedKakaoSubject("subject")).isEqualTo(member);
    verify(events).publishEvent(any(Object.class));
  }

  @Test
  void onlyWithdrawalAnnouncesLeaving() {
    service.changeSecurity(member.id(), "ADMIN", "ACTIVE", "검수 담당자 지정", "test-operator");
    service.changeSecurity(member.id(), "USER", "SUSPENDED", "운영 정지", "test-operator");
    verify(events, never()).publishEvent(any(Object.class));
    service.changeSecurity(member.id(), "USER", "WITHDRAWN", "본인 회원 탈퇴", member.id().toString());
    verify(events).publishEvent(new MemberChange(MemberChange.Kind.WITHDRAWN, member.id()));
  }
}
