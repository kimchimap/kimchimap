package kr.kimchimap.restaurant.dto;

import jakarta.validation.constraints.*;

public record ProposedRestaurant(
    @NotBlank @Size(max = 200) String name,
    @NotBlank @Size(max = 500) String address,
    @Size(max = 64) String phone,
    @NotNull @DecimalMin("32") @DecimalMax("39.5") Double latitude,
    @NotNull @DecimalMin("124") @DecimalMax("132") Double longitude,
    /** 검색으로 고른 가게의 카카오 장소 ID. 지도에서 위치만 찍은 제보에는 없다. */
    @Pattern(regexp = "[0-9]{1,20}") String placeId) {}
