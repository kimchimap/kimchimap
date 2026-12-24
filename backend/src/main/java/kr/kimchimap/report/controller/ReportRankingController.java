package kr.kimchimap.report.controller;

import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import kr.kimchimap.auth.dto.AuthenticatedMember;
import kr.kimchimap.report.dto.ReportRanking;
import kr.kimchimap.report.service.ReportRankingService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@SecurityRequirement(name = "serviceBearer")
public class ReportRankingController {
  private final ReportRankingService rankings;

  public ReportRankingController(ReportRankingService rankings) {
    this.rankings = rankings;
  }

  /** 승인된 제보 건수로 매긴 순위다. 50위까지와 요청한 회원 본인의 순위를 준다. */
  @GetMapping("/api/v1/rankings/reports")
  public ReportRanking reports(
      @AuthenticationPrincipal AuthenticatedMember member,
      @RequestParam(defaultValue = "ALL") ReportRanking.Period period) {
    return rankings.ranking(period, member.memberId());
  }
}
