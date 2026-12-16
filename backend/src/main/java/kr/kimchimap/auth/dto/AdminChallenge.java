package kr.kimchimap.auth.dto;

import java.util.UUID;

/** 비밀번호를 확인한 뒤 인증번호를 기다리는 상태. 새로 연결할 때만 newOtpSecret이 있다. */
public record AdminChallenge(UUID memberId, long securityVersion, byte[] newOtpSecret) {
  @Override
  public String toString() {
    return "AdminChallenge[memberId=" + memberId + "]";
  }
}
