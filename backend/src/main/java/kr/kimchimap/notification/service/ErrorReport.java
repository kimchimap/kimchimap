package kr.kimchimap.notification.service;

import java.time.Instant;

/** 에러 채널로 보낼 한 건. 요청 정보는 메서드와 경로만 담고 쿼리·헤더·본문은 담지 않는다. */
public record ErrorReport(
    Instant occurredAt,
    String source,
    String message,
    String stackTrace,
    String requestMethod,
    String requestPath,
    String traceId) {}
