package kr.kimchimap.member.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.dto.MemberProfile;
import kr.kimchimap.member.dto.MemberRegistration;
import kr.kimchimap.member.repository.MemberRepository;
import kr.kimchimap.member.repository.MemberRepository.ProfileState;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DuplicateKeyException;

class MemberServiceTest {
  private final MemberRepository repository = mock(MemberRepository.class);
  private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
  private final MemberService service = new MemberService(repository, events);
  private final MemberIdentity member =
      new MemberIdentity(UUID.randomUUID(), "USER", "ACTIVE", 0, false);

  @Test
  void firstLoginDoesNotAnnounceJoin() {
    when(repository.findOrCreate("subject"))
        .thenReturn(new MemberRegistration(member, true), new MemberRegistration(member, false));
    assertThat(service.loginWithVerifiedKakaoSubject("subject")).isEqualTo(member);
    assertThat(service.loginWithVerifiedKakaoSubject("subject")).isEqualTo(member);
    verify(events, never()).publishEvent(any(Object.class));
  }

  @Test
  void onlyFirstNicknameAnnouncesJoin() {
    when(repository.lockProfile(member.id()))
        .thenReturn(
            Optional.of(new ProfileState("KAKAO", false)),
            Optional.of(new ProfileState("KAKAO", true)));
    assertThat(service.saveProfile(member.id(), " 김치러버 ", null, false))
        .isEqualTo(new MemberProfile("김치러버", null));
    verify(repository).saveProfile(member.id(), "김치러버", null);
    verify(events).publishEvent(new MemberChange(MemberChange.Kind.JOINED, member.id()));
    service.saveProfile(member.id(), "김치러버2", null, false);
    verify(events).publishEvent(any(Object.class));
  }

  @Test
  void administratorNicknameIsNotAJoin() {
    when(repository.lockProfile(member.id()))
        .thenReturn(Optional.of(new ProfileState("ADMIN", false)));
    service.saveProfile(member.id(), "관리자", null, true);
    verify(events, never()).publishEvent(any(Object.class));
  }

  @Test
  void rejectsMalformedReservedAndDuplicateNicknames() {
    for (String bad : new String[] {null, "", "김", "열세글자가넘는닉네임이에요", "김치 러버", "kimchi-map", "김치😀"})
      assertThatThrownBy(() -> service.saveProfile(member.id(), bad, null, false))
          .isInstanceOfSatisfying(
              ApiException.class, e -> assertThat(e.code()).isEqualTo("NICKNAME_INVALID"));
    for (String reserved : new String[] {"관리자", "김치맵운영자", "Admin_01", "국산김치맵"})
      assertThatThrownBy(() -> service.saveProfile(member.id(), reserved, null, false))
          .isInstanceOfSatisfying(
              ApiException.class, e -> assertThat(e.code()).isEqualTo("NICKNAME_RESERVED"));
    verify(repository, never()).saveProfile(any(), any(), any());
    when(repository.lockProfile(member.id()))
        .thenReturn(Optional.of(new ProfileState("KAKAO", false)));
    doThrow(new DuplicateKeyException("member_nickname_unique"))
        .when(repository)
        .saveProfile(member.id(), "김치러버", null);
    assertThatThrownBy(() -> service.saveProfile(member.id(), "김치러버", null, false))
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> {
              assertThat(e.status().value()).isEqualTo(409);
              assertThat(e.code()).isEqualTo("NICKNAME_TAKEN");
            });
    verify(events, never()).publishEvent(any(Object.class));
  }

  @Test
  void onlyWithdrawalOfJoinedMemberAnnouncesLeaving() {
    service.changeSecurity(member.id(), "ADMIN", "ACTIVE", "검수 담당자 지정", "test-operator");
    service.changeSecurity(member.id(), "USER", "SUSPENDED", "운영 정지", "test-operator");
    // 프로필 등록을 마치지 않고 나간 계정은 가입한 적이 없으므로 알리지 않는다.
    service.changeSecurity(member.id(), "USER", "WITHDRAWN", "본인 회원 탈퇴", member.id().toString());
    verify(events, never()).publishEvent(any(Object.class));
    when(repository.changeSecurity(
            member.id(), "USER", "WITHDRAWN", "본인 회원 탈퇴", member.id().toString()))
        .thenReturn(true);
    service.changeSecurity(member.id(), "USER", "WITHDRAWN", "본인 회원 탈퇴", member.id().toString());
    verify(events).publishEvent(new MemberChange(MemberChange.Kind.WITHDRAWN, member.id()));
  }
}
