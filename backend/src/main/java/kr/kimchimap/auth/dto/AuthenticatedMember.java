package kr.kimchimap.auth.dto;

import java.util.UUID;

/** registered가 거짓이면 프로필 등록 전이라 가입에 필요한 요청만 받는다. */
public record AuthenticatedMember(UUID memberId, UUID sessionId, String role, boolean registered)
    implements java.security.Principal {
  @Override
  public String getName() {
    return memberId.toString();
  }
}
