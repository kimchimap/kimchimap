package kr.kimchimap.restaurant.service;

import java.util.UUID;
import kr.kimchimap.global.web.ApiException;
import kr.kimchimap.restaurant.dto.ProposedRestaurant;
import kr.kimchimap.restaurant.entity.BusinessPhone;
import kr.kimchimap.restaurant.repository.RestaurantRegistrationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RestaurantRegistrationService {
  private final RestaurantRegistrationRepository restaurants;

  public RestaurantRegistrationService(RestaurantRegistrationRepository restaurants) {
    this.restaurants = restaurants;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public UUID registerReviewed(ProposedRestaurant input) {
    var phone = BusinessPhone.parse(input.phone());
    if (input.phone() != null && !input.phone().isBlank() && phone == null)
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_BUSINESS_PHONE", "가게 전화번호 형식을 확인해 주세요.");
    if (input.placeId() != null) {
      var linked = restaurants.findByPlace(input.placeId());
      if (linked.isPresent()) {
        // 같은 장소가 이미 등록돼 있으면 새로 만들지 않고 그 가게에 원산지를 더한다.
        if (linked.get().published()) return linked.get().id();
        throw new ApiException(
            HttpStatus.CONFLICT,
            "RESTAURANT_MATCH_REQUIRED",
            "이 장소는 공개하지 않는 가게로 등록돼 있습니다. 가게 정보를 먼저 확인해 주세요.");
      }
    }
    if (restaurants.duplicate(input))
      throw new ApiException(
          HttpStatus.CONFLICT,
          "RESTAURANT_MATCH_REQUIRED",
          "같은 이름의 가게가 같은 주소나 가까운 위치에 있습니다. 기존 가게 여부를 확인해 주세요.");
    UUID id = restaurants.create(input, phone);
    if (input.placeId() != null) restaurants.linkPlace(id, input.placeId());
    return id;
  }
}
