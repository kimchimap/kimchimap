package kr.kimchimap.notification.config;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxyUtil;
import ch.qos.logback.core.AppenderBase;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.time.Instant;
import java.util.Map;
import kr.kimchimap.notification.service.ErrorNotifier;
import kr.kimchimap.notification.service.ErrorReport;

/** ERROR 수준 로그를 에러 알림으로 넘긴다. 처리되지 않은 요청 예외와 예약·비동기 작업의 예외도 프레임워크가 ERROR로 남기므로 이 한 경로로 모인다. */
public class ErrorLogAppender extends AppenderBase<ILoggingEvent> {
  /** 서버 로그에는 찍지 않고 에러 채널에만 스택을 넘길 때 쓰는 로그 key. */
  public static final String ATTACHED_EXCEPTION = "exception";

  private static final String OWN_PACKAGE = "kr.kimchimap.notification";
  private final ErrorNotifier notifier;

  public ErrorLogAppender(ErrorNotifier notifier) {
    this.notifier = notifier;
  }

  @Override
  protected void append(ILoggingEvent event) {
    // 알림 전송 과정의 로그가 다시 알림을 만들지 않게 자기 패키지와 전송 스레드를 제외한다.
    if (!event.getLevel().isGreaterOrEqual(Level.ERROR)
        || event.getLoggerName().startsWith(OWN_PACKAGE)
        || notifier.isWorkerThread()) return;
    Map<String, String> context = event.getMDCPropertyMap();
    notifier.report(
        new ErrorReport(
            Instant.ofEpochMilli(event.getTimeStamp()),
            event.getLoggerName(),
            event.getFormattedMessage(),
            stackTrace(event),
            context.get("requestMethod"),
            context.get("requestPath"),
            context.get("traceId")));
  }

  private static String stackTrace(ILoggingEvent event) {
    if (event.getThrowableProxy() != null)
      return ThrowableProxyUtil.asString(event.getThrowableProxy());
    if (event.getKeyValuePairs() == null) return null;
    for (var pair : event.getKeyValuePairs()) {
      if (ATTACHED_EXCEPTION.equals(pair.key) && pair.value instanceof Throwable throwable) {
        var text = new StringWriter();
        throwable.printStackTrace(new PrintWriter(text));
        return text.toString();
      }
    }
    return null;
  }
}
