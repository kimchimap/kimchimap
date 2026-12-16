package kr.kimchimap.backoffice.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import kr.kimchimap.backoffice.dto.AdminOverview;
import kr.kimchimap.backoffice.service.AdminOverviewService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/overview")
@SecurityRequirement(name = "serviceBearer")
public class AdminOverviewController {
  private final AdminOverviewService overview;

  public AdminOverviewController(AdminOverviewService overview) {
    this.overview = overview;
  }

  @GetMapping
  public AdminOverview.View overview() {
    return overview.overview();
  }
}
