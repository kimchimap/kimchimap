package kr.kimchimap;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.Map;
import java.util.UUID;
import kr.kimchimap.auth.service.JwtService;
import kr.kimchimap.auth.service.SessionService;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.service.MemberService;
import org.junit.jupiter.api.Tag;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.MountableFile;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@Testcontainers
@Tag("integration")
@org.springframework.test.annotation.DirtiesContext(
    classMode = org.springframework.test.annotation.DirtiesContext.ClassMode.AFTER_CLASS)
public abstract class ApplicationIntegrationSupport {
  @Container
  protected static final GenericContainer<?> DATABASE =
      new GenericContainer<>(
              "postgis/postgis:18-3.6@sha256:60f6ad1d21ea86a67d47780b9a0d1e1d200500f62b19293fa834d0dea80b8677")
          .withCreateContainerCmdModifier(command -> command.withPlatform("linux/amd64"))
          .withEnv(
              Map.of(
                  "POSTGRES_DB",
                  "kimchimap",
                  "POSTGRES_PASSWORD",
                  "test-admin",
                  "APP_PASSWORD",
                  "test-app",
                  "MIGRATOR_PASSWORD",
                  "test-migrator"))
          .withCopyFileToContainer(
              MountableFile.forHostPath(Path.of("../infra/init-roles.sh")),
              "/docker-entrypoint-initdb.d/20-roles.sh")
          .withExposedPorts(5432)
          .waitingFor(
              Wait.forSuccessfulCommand(
                  "PGPASSWORD=test-app psql -h 127.0.0.1 -U kimchimap_app -d kimchimap -v ON_ERROR_STOP=1 -c 'SELECT 1'"))
          .withStartupTimeout(Duration.ofMinutes(2));

  @Container
  static final GenericContainer<?> REDIS =
      new GenericContainer<>(
              "redis:8.10.1-alpine@sha256:becdda6c7f4b3fb42e42fd7f120bbf5c54c4caaaf16f26da24e4563d2c1f0576")
          .withCommand("redis-server", "--requirepass", "test-redis")
          .withExposedPorts(6379);

  @DynamicPropertySource
  static void infrastructure(DynamicPropertyRegistry properties) {
    properties.add(
        "spring.datasource.url",
        () ->
            "jdbc:postgresql://"
                + DATABASE.getHost()
                + ":"
                + DATABASE.getMappedPort(5432)
                + "/kimchimap");
    properties.add("spring.datasource.password", () -> "test-app");
    properties.add("spring.flyway.password", () -> "test-migrator");
    properties.add("spring.data.redis.host", REDIS::getHost);
    properties.add("spring.data.redis.port", () -> REDIS.getMappedPort(6379));
    properties.add("spring.data.redis.password", () -> "test-redis");
  }

  @LocalServerPort int port;
  @Autowired protected JdbcTemplate jdbc;
  @Autowired protected StringRedisTemplate redis;
  @Autowired private MemberService viewerAccounts;
  @Autowired private SessionService viewerSessions;
  @Autowired private JwtService viewerTokens;
  private String viewer;
  protected final HttpClient client =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  /** 테스트 사진 저장소가 OS 임시 폴더에 쌓이지 않도록 JVM 종료 때 함께 지운다. */
  protected static Path temporaryMediaRoot(String prefix) {
    try {
      Path root = Files.createTempDirectory(prefix);
      Runtime.getRuntime()
          .addShutdownHook(
              new Thread(
                  () -> {
                    try (var paths = Files.walk(root)) {
                      for (Path path : paths.sorted(Comparator.reverseOrder()).toList())
                        Files.deleteIfExists(path);
                    } catch (IOException exception) {
                      System.err.println("테스트 임시 사진 정리가 완료되지 않았습니다.");
                    }
                  }));
      return root;
    } catch (IOException exception) {
      throw new IllegalStateException(exception);
    }
  }

  /** 관리자 권한은 OTP까지 확인한 세션에만 있으므로 관리자면 그 세션을 만든다. */
  protected static SessionService.Issued signIn(SessionService sessions, MemberIdentity member) {
    return member.role().equals("ADMIN")
        ? sessions.createAdministrator(member)
        : sessions.create(member);
  }

  /** 닉네임까지 정해 가입을 마친 회원을 만든다. 가입을 마치기 전에는 가입에 필요한 요청만 받기 때문이다. */
  protected static MemberIdentity join(MemberService members, String subject) {
    var member = members.loginWithVerifiedKakaoSubject(subject);
    members.saveProfile(member.id(), nickname(), null, false);
    return members.requireActive(member.id());
  }

  protected static String nickname() {
    return "t" + UUID.randomUUID().toString().replace("-", "").substring(0, 11);
  }

  /** 조회는 DB 시각으로 공개 여부를 판단하므로 컨테이너와 이 컴퓨터의 시계가 달라도 흔들리지 않게 한다. */
  protected Instant databaseNow() {
    return jdbc.queryForObject("SELECT CURRENT_TIMESTAMP", OffsetDateTime.class).toInstant();
  }

  protected String base() {
    return "http://127.0.0.1:" + port;
  }

  protected HttpResponse<String> get(String path) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + path)).GET().build(),
        HttpResponse.BodyHandlers.ofString());
  }

  /** 지도와 가게 정보는 로그인한 회원에게만 주므로, 그 조회 검사는 일반 회원으로 요청한다. */
  protected String memberAuthorization() {
    if (viewer == null)
      viewer =
          "Bearer "
              + viewerTokens.issue(
                  viewerSessions
                      .create(join(viewerAccounts, "test-viewer-" + UUID.randomUUID()))
                      .session());
    return viewer;
  }

  protected HttpResponse<String> memberGet(String path) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create(base() + path))
            .header("Authorization", memberAuthorization())
            .GET()
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }
}
