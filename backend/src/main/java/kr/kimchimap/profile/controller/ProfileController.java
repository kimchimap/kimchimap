package kr.kimchimap.profile.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import kr.kimchimap.auth.dto.AuthenticatedMember;
import kr.kimchimap.profile.dto.ProfileUpdate;
import kr.kimchimap.profile.dto.ProfileView;
import kr.kimchimap.profile.service.ProfileService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
@SecurityRequirement(name = "serviceBearer")
public class ProfileController {
  private final ProfileService profiles;

  public ProfileController(ProfileService profiles) {
    this.profiles = profiles;
  }

  /** 처음 저장하면 가입이 끝난다. 그 뒤로는 닉네임과 사진을 바꾼다. */
  @PutMapping("/api/v1/members/me/profile")
  public ProfileView save(
      @AuthenticationPrincipal AuthenticatedMember member, @Valid @RequestBody ProfileUpdate body) {
    return profiles.save(member, body);
  }
}
