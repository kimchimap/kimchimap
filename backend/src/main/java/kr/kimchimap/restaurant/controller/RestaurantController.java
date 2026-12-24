package kr.kimchimap.restaurant.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import java.util.UUID;
import kr.kimchimap.restaurant.dto.RegisteredPlaces;
import kr.kimchimap.restaurant.dto.RestaurantDetail;
import kr.kimchimap.restaurant.service.RestaurantQueryService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/restaurants")
@SecurityRequirement(name = "serviceBearer")
public class RestaurantController {
  private final RestaurantQueryService service;

  public RestaurantController(RestaurantQueryService service) {
    this.service = service;
  }

  @PostMapping("/places")
  public RegisteredPlaces places(@Valid @RequestBody RegisteredPlaces.PlaceLookup lookup) {
    return service.registeredPlaces(lookup);
  }

  @GetMapping("/{id}")
  public RestaurantDetail detail(@PathVariable UUID id) {
    return service.detail(id);
  }
}
