package kr.kimchimap.like.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import java.util.UUID;
import kr.kimchimap.like.service.LikeService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/restaurants/{restaurantId}/likes")
@SecurityRequirement(name = "serviceBearer")
public class LikeCountController {
  public record LikeCount(long count) {}

  private final LikeService likes;

  public LikeCountController(LikeService likes) {
    this.likes = likes;
  }

  @GetMapping
  public LikeCount count(@PathVariable UUID restaurantId) {
    return new LikeCount(likes.count(restaurantId));
  }
}
