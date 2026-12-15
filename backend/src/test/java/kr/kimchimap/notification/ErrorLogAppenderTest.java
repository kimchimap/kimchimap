package kr.kimchimap.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import kr.kimchimap.notification.config.ErrorLogAppender;
import kr.kimchimap.notification.service.ErrorNotifier;
import kr.kimchimap.notification.service.ErrorReport;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;

class ErrorLogAppenderTest {
  private final ErrorNotifier notifier = mock(ErrorNotifier.class);
  private final LoggerContext context = (LoggerContext) LoggerFactory.getILoggerFactory();
  private ErrorLogAppender appender;

  @BeforeEach
  void attach() {
    appender = new ErrorLogAppender(notifier);
    appender.setContext(context);
    appender.start();
    context.getLogger(Logger.ROOT_LOGGER_NAME).addAppender(appender);
  }

  @AfterEach
  void detach() {
    context.getLogger(Logger.ROOT_LOGGER_NAME).detachAppender(appender);
    appender.stop();
    MDC.clear();
  }

  @Test
  void errorLogBecomesReportWithRequestContextAndAttachedStack() {
    MDC.put("traceId", "trace-1");
    MDC.put("requestMethod", "GET");
    MDC.put("requestPath", "/api/v1/restaurants/1");
    var failure = new IllegalStateException("저장 실패");
    LoggerFactory.getLogger("kr.kimchimap.global.web.ApiExceptionHandler")
        .atError()
        .addKeyValue("exception", failure)
        .log("요청 처리 실패: type={}", "IllegalStateException");
    LoggerFactory.getLogger("org.springframework.scheduling.support.TaskUtils")
        .error("Unexpected error occurred in scheduled task", new RuntimeException("예약 실패"));
    var reports = ArgumentCaptor.forClass(ErrorReport.class);
    verify(notifier, org.mockito.Mockito.times(2)).report(reports.capture());
    var handled = reports.getAllValues().get(0);
    assertThat(handled.message()).isEqualTo("요청 처리 실패: type=IllegalStateException");
    assertThat(handled.stackTrace())
        .contains("java.lang.IllegalStateException: 저장 실패")
        .contains("ErrorLogAppenderTest");
    assertThat(handled.requestMethod()).isEqualTo("GET");
    assertThat(handled.requestPath()).isEqualTo("/api/v1/restaurants/1");
    assertThat(handled.traceId()).isEqualTo("trace-1");
    assertThat(reports.getAllValues().get(1).stackTrace())
        .contains("java.lang.RuntimeException: 예약 실패");
  }

  @Test
  void lowerLevelsOwnLogsAndSenderThreadDoNotLoopBack() {
    LoggerFactory.getLogger("kr.kimchimap.report.service.ReportService").warn("경고");
    LoggerFactory.getLogger("kr.kimchimap.notification.client.DiscordWebhookClient").error("전송 실패");
    when(notifier.isWorkerThread()).thenReturn(true);
    LoggerFactory.getLogger("kr.kimchimap.report.service.ReportService").error("전송 중 오류");
    verify(notifier, never()).report(any());
  }
}
