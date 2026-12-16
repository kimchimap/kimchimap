package kr.kimchimap.notification.config;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.LoggerContext;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import kr.kimchimap.notification.service.ErrorNotifier;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/** 에러 웹훅이 설정된 경우에만 로그 수집기를 붙이고 종료할 때 뗀다. */
@Component
public class ErrorLogRegistration {
  private static final String NAME = "DISCORD_ERRORS";
  private final ErrorNotifier notifier;
  private ErrorLogAppender appender;

  public ErrorLogRegistration(ErrorNotifier notifier) {
    this.notifier = notifier;
  }

  @PostConstruct
  void attach() {
    if (!notifier.enabled()
        || !(LoggerFactory.getILoggerFactory() instanceof LoggerContext context)) return;
    appender = new ErrorLogAppender(notifier);
    appender.setName(NAME);
    appender.setContext(context);
    appender.start();
    context.getLogger(Logger.ROOT_LOGGER_NAME).addAppender(appender);
  }

  @PreDestroy
  void detach() {
    if (appender == null || !(LoggerFactory.getILoggerFactory() instanceof LoggerContext context))
      return;
    context.getLogger(Logger.ROOT_LOGGER_NAME).detachAppender(appender);
    appender.stop();
  }
}
