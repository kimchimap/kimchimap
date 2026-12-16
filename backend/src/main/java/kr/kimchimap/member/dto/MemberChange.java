package kr.kimchimap.member.dto;

import java.util.UUID;

/** 커밋된 회원 가입·탈퇴 사실. 공급자 식별자와 개인정보는 담지 않는다. */
public record MemberChange(Kind kind, UUID memberId) {
  public enum Kind {
    JOINED,
    WITHDRAWN
  }
}
