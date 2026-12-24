package kr.kimchimap.member.dto;

import java.util.UUID;

public record MemberProfile(String nickname, UUID avatarMediaId) {}
