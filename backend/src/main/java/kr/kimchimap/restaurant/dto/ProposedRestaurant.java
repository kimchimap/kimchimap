package kr.kimchimap.restaurant.dto;

import jakarta.validation.constraints.*;

public record ProposedRestaurant(
    @NotBlank @Size(max = 200) String name,
    @NotBlank @Size(max = 500) String address,
    @Size(max = 64) String phone,
    @NotNull @DecimalMin("32") @DecimalMax("39.5") Double latitude,
    @NotNull @DecimalMin("124") @DecimalMax("132") Double longitude,
    /** 검색으로 고른 가게의 카카오 장소 ID. 새 제보에는 꼭 있고, 예전에 위치만 찍어 접수한 제보에만 없다. */
    @Pattern(regexp = "[0-9]{1,20}") String placeId) {}
