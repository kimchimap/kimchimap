package kr.kimchimap.member.dto;

import java.util.UUID;

/** registered는 가입을 마쳤는지다. 닉네임을 정한 회원과 서버에서 만든 관리자 계정이 해당한다. */
public record MemberIdentity(
    UUID id, String role, String status, long securityVersion, boolean registered) {}
