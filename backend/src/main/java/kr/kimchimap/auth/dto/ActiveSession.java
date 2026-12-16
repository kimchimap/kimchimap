package kr.kimchimap.auth.dto;

import java.time.Instant;
import java.util.UUID;

/** administrator는 비밀번호와 OTP를 모두 확인한 관리자 로그인으로 만든 세션만 참이다. */
public record ActiveSession(
    UUID id, UUID memberId, long securityVersion, Instant expiresAt, boolean administrator) {}
