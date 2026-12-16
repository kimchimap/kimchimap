package kr.kimchimap.auth.config;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import kr.kimchimap.auth.service.AdminAccountService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

/** 가입 화면이 없는 관리자 계정을 서버에서 다룬다. 비밀번호는 인자가 아니라 표준 입력으로만 받는다. */
@Component
@ConditionalOnProperty("app.admin.command")
public class AdminAccountCommand implements ApplicationRunner {
  private final AdminAccountService accounts;
  private final ConfigurableApplicationContext context;
  private final String command;
  private final String loginId;

  public AdminAccountCommand(
      AdminAccountService accounts,
      ConfigurableApplicationContext context,
      @Value("${app.admin.command}") String command,
      @Value("${app.admin.login-id:}") String loginId) {
    this.accounts = accounts;
    this.context = context;
    this.command = command;
    this.loginId = loginId;
  }

  @Override
  public void run(ApplicationArguments args) throws IOException {
    try {
      execute();
      System.out.printf("관리자 계정 처리 완료: %s %s%n", command, loginId);
    } catch (IllegalArgumentException exception) {
      // 잘못 입력한 값은 호출 기록 없이 이유만 보여 준다.
      System.err.println(exception.getMessage());
      System.exit(1);
    } finally {
      context.close();
    }
  }

  public void execute() throws IOException {
    String actor = "server-command:" + System.getProperty("user.name", "unknown");
    switch (command) {
      case "create" -> accounts.create(loginId, password(), actor);
      case "password" -> accounts.changePassword(loginId, password(), actor);
      case "reset-otp" -> accounts.unlinkOtp(loginId, actor);
      case "suspend" -> accounts.suspend(loginId, actor);
      case "activate" -> accounts.activate(loginId, actor);
      default ->
          throw new IllegalArgumentException(
              "관리자 계정 명령은 create, password, reset-otp, suspend, activate입니다.");
    }
  }

  private static String password() throws IOException {
    return new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)).readLine();
  }
}
