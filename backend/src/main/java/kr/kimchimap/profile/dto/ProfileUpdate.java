package kr.kimchimap.profile.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** avatarMediaId가 없으면 기본 그림을 쓴다. */
public record ProfileUpdate(@NotBlank @Size(max = 40) String nickname, UUID avatarMediaId) {}
