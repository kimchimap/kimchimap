package kr.kimchimap.restaurant.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/** 카카오 장소 검색 결과 가운데 이미 지도에 올라와 있는 가게. */
public record RegisteredPlaces(List<RegisteredPlace> items) {
  public record RegisteredPlace(String placeId, UUID restaurantId) {}

  public record PlaceLookup(
      @NotEmpty @Size(max = 15) List<@NotNull @Valid PlaceCandidate> places) {}

  public record PlaceCandidate(
      @NotNull @Pattern(regexp = "[0-9]{1,20}") String placeId,
      @NotBlank @Size(max = 200) String name,
      @NotNull @DecimalMin("32") @DecimalMax("39.5") Double latitude,
      @NotNull @DecimalMin("124") @DecimalMax("132") Double longitude) {}
}
