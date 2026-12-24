package kr.kimchimap.profile.service;

import kr.kimchimap.auth.dto.AuthenticatedMember;
import kr.kimchimap.media.service.MediaService;
import kr.kimchimap.member.service.MemberService;
import kr.kimchimap.profile.dto.ProfileUpdate;
import kr.kimchimap.profile.dto.ProfileView;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProfileService {
  private final MemberService members;
  private final MediaService media;

  public ProfileService(MemberService members, MediaService media) {
    this.members = members;
    this.media = media;
  }

  /** 사진 확정과 회원 행 연결을 한 트랜잭션에 묶어, 쓰이지 않는 사진 정리와 엇갈리지 않게 한다. */
  @Transactional
  public ProfileView save(AuthenticatedMember member, ProfileUpdate input) {
    if (input.avatarMediaId() != null) media.attachAvatar(member.memberId(), input.avatarMediaId());
    var saved =
        members.saveProfile(
            member.memberId(),
            input.nickname(),
            input.avatarMediaId(),
            member.role().equals("ADMIN"));
    return new ProfileView(saved.nickname(), saved.avatarMediaId());
  }
}
