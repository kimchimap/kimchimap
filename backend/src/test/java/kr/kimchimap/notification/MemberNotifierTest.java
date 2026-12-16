package kr.kimchimap.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import kr.kimchimap.member.dto.MemberChange;
import kr.kimchimap.member.service.MemberService;
import kr.kimchimap.notification.client.DiscordWebhookClient;
import kr.kimchimap.notification.config.NotificationSettings;
import kr.kimchimap.notification.service.MemberNotifier;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class MemberNotifierTest {
  private final Clock clock = Clock.fixed(Instant.parse("2026-12-15T12:00:00Z"), ZoneOffset.UTC);
  private final MemberService members = mock(MemberService.class);

  private MemberNotifier notifier(String webhook) {
    return new MemberNotifier(
        members,
        new DiscordWebhookClient(),
        new NotificationSettings(new MockEnvironment(), webhook, "", "test"),
        clock);
  }

  @Test
  void joinAndWithdrawalReportTheFactAndCurrentMemberCount() throws Exception {
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord.webhook().toString());
      when(members.countExcludingWithdrawn()).thenReturn(12L, 11L);
      UUID member = UUID.randomUUID();
      notifier.onMemberChange(new MemberChange(MemberChange.Kind.JOINED, member));
      String joined = discord.await().body();
      assertThat(joined)
          .contains("[회원] 신규 가입")
          .contains("현재 전체 회원 수: 12명 (탈퇴 제외)")
          .contains("2026-12-15 21:00 KST")
          .doesNotContain(member.toString());
      notifier.onMemberChange(new MemberChange(MemberChange.Kind.WITHDRAWN, member));
      assertThat(discord.await().body()).contains("[회원] 탈퇴").contains("현재 전체 회원 수: 11명 (탈퇴 제외)");
    }
  }

  @Test
  void blankWebhookSendsNothingAndSkipsCounting() {
    notifier("").onMemberChange(new MemberChange(MemberChange.Kind.JOINED, UUID.randomUUID()));
    verify(members, never()).countExcludingWithdrawn();
  }

  @Test
  void deliveryOrCountingFailureStaysInsideTheNotifier() throws Exception {
    try (var discord = new FakeDiscord()) {
      var notifier = notifier(discord.webhook().toString());
      when(members.countExcludingWithdrawn())
          .thenThrow(new IllegalStateException("DB 연결 실패"))
          .thenReturn(3L, 4L);
      var change = new MemberChange(MemberChange.Kind.JOINED, UUID.randomUUID());
      assertThatCode(() -> notifier.onMemberChange(change)).doesNotThrowAnyException();
      discord.replyNext(FakeDiscord.Reply.status(500));
      assertThatCode(() -> notifier.onMemberChange(change)).doesNotThrowAnyException();
      assertThat(discord.await().body()).contains("3명");
      notifier.onMemberChange(change);
      assertThat(discord.await().body()).contains("4명");
    }
  }
}
