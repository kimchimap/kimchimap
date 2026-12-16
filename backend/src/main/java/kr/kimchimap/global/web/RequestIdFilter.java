package kr.kimchimap.global.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter extends OncePerRequestFilter {
  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String traceId = UUID.randomUUID().toString();
    response.setHeader("X-Request-Id", traceId);
    // 오류 알림에는 메서드와 경로만 남긴다. 쿼리스트링·헤더·본문은 담지 않는다.
    String path = request.getRequestURI() == null ? "" : request.getRequestURI();
    try (MDC.MDCCloseable ignored = MDC.putCloseable("traceId", traceId);
        MDC.MDCCloseable method = MDC.putCloseable("requestMethod", request.getMethod());
        MDC.MDCCloseable location =
            MDC.putCloseable("requestPath", path.length() > 200 ? path.substring(0, 200) : path)) {
      chain.doFilter(request, response);
    }
  }
}
