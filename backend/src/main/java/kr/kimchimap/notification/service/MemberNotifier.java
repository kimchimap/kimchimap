package kr.kimchimap.notification.service;

import jakarta.annotation.PreDestroy;
import java.net.URI;
import java.time.Clock;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.service.MemberService;
import kr.kimchimap.notification.client.DiscordWebhookClient;
import kr.kimchimap.notification.config.NotificationSettings;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 커밋된 가입·탈퇴를 운영 채널로 알린다. 회원 테이블에는 이메일·닉네임이 없으므로 사실과 전체 회원 수만 보낸다. 표시 이름이 생기면 문구 조립에 한 줄을 더한다. */
@Service
public class MemberNotifier {
  private static final DateTimeFormatter TIME =
      DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm 'KST'").withZone(ZoneId.of("Asia/Seoul"));
  private static final Logger log = LoggerFactory.getLogger(MemberNotifier.class);
  private final MemberService members;
  private final DiscordWebhookClient client;
  private final URI webhook;
  private final Clock clock;
  private final ExecutorService executor;

  public MemberNotifier(
      MemberService members,
      DiscordWebhookClient client,
      NotificationSettings settings,
      Clock clock) {
    this.members = members;
    this.client = client;
    this.webhook = settings.operationsWebhook().orElse(null);
    this.clock = clock;
    executor =
        new ThreadPoolExecutor(
            1,
            1,
            0,
            TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(50),
            task -> {
              Thread thread = new Thread(task, "member-notifier");
              thread.setDaemon(true);
              return thread;
            });
  }

  /** 로그인·탈퇴 요청은 알림을 기다리지 않는다. 큐가 가득 차면 알림만 버린다. */
  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onMemberChange(MemberChange change) {
    if (webhook == null) return;
    try {
      executor.execute(() -> notify(change));
    } catch (RejectedExecutionException exception) {
      log.warn("회원 알림 대기열이 가득 차 알림을 버렸습니다.");
    }
  }

  private void notify(MemberChange change) {
    try {
      String text =
          "**[회원] "
              + (change.kind() == MemberChange.Kind.JOINED ? "신규 가입" : "탈퇴")
              + "**\n현재 전체 회원 수: "
              + members.countExcludingWithdrawn()
              + "명 (탈퇴 제외)\n시각: "
              + TIME.format(clock.instant());
      client.send(webhook, text, null);
    } catch (RuntimeException exception) {
      log.warn("회원 알림 전송 실패: type={}", exception.getClass().getSimpleName());
    }
  }

  @PreDestroy
  void stop() {
    executor.shutdownNow();
  }
}
