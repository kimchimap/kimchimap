package kr.kimchimap.global.web;

import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {
  @ExceptionHandler(org.springframework.dao.DataAccessException.class)
  ProblemDetail dependencyFailure(org.springframework.dao.DataAccessException exception) {
    logFailure("의존 서비스 실패", exception);
    return problem(
        HttpStatus.SERVICE_UNAVAILABLE,
        "DEPENDENCY_UNAVAILABLE",
        "필요한 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
  }

  @ExceptionHandler(ApiException.class)
  ProblemDetail businessFailure(ApiException exception) {
    return problem(exception.status(), exception.code(), exception.getMessage());
  }

  @ExceptionHandler({
    org.springframework.web.multipart.support.MissingServletRequestPartException.class,
    org.springframework.web.bind.MissingServletRequestParameterException.class,
    org.springframework.web.bind.MissingRequestHeaderException.class,
    org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
    org.springframework.http.converter.HttpMessageNotReadableException.class,
    org.springframework.web.bind.MethodArgumentNotValidException.class
  })
  ProblemDetail invalidRequest(Exception exception) {
    return problem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "입력 형식과 필수 항목을 확인해 주세요.");
  }

  @ExceptionHandler(org.springframework.web.multipart.MaxUploadSizeExceededException.class)
  ProblemDetail uploadTooLarge(Exception exception) {
    return problem(HttpStatus.CONTENT_TOO_LARGE, "IMAGE_SIZE_LIMIT", "사진은 10MB 이하로 첨부해 주세요.");
  }

  @ExceptionHandler(org.springframework.web.HttpMediaTypeNotSupportedException.class)
  ProblemDetail unsupportedType(Exception exception) {
    return problem(
        HttpStatus.UNSUPPORTED_MEDIA_TYPE, "UNSUPPORTED_CONTENT_TYPE", "지원되는 요청 형식으로 전송해 주세요.");
  }

  private ProblemDetail problem(HttpStatus status, String code, String message) {
    var problem = ProblemDetail.forStatusAndDetail(status, message);
    problem.setTitle("요청 처리 실패");
    problem.setProperty("code", code);
    problem.setProperty("traceId", MDC.get("traceId"));
    return problem;
  }

  @ExceptionHandler(Exception.class)
  ProblemDetail unexpectedFailure(Exception exception) {
    logFailure("요청 처리 실패", exception);
    return problem(
        HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
  }

  // 스택 트레이스는 서버 로그 본문에 찍지 않고 로그 key로만 붙여 비공개 에러 채널 수집기가 읽게 한다.
  private static void logFailure(String summary, Exception exception) {
    org.slf4j.LoggerFactory.getLogger(ApiExceptionHandler.class)
        .atError()
        .addKeyValue("exception", exception)
        .log(
            "{}: type={}, traceId={}",
            summary,
            exception.getClass().getSimpleName(),
            MDC.get("traceId"));
  }
}
