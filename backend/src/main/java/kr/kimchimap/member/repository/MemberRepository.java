package kr.kimchimap.member.repository;

import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.dto.MemberRegistration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class MemberRepository {
  private final JdbcClient jdbc;

  public MemberRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public MemberRegistration findOrCreate(String subject) {
    // 탈퇴가 식별자 연결을 지우는 순간과 겹치면 조회가 비므로 삽입부터 다시 시도한다.
    for (int attempt = 0; attempt < 3; attempt++) {
      var created =
          jdbc.sql(
                  """
          INSERT INTO app.member(id, provider, provider_subject) VALUES (:id, 'KAKAO', :subject)
          ON CONFLICT(provider,provider_subject) DO NOTHING
          RETURNING id,role,status,security_version
          """)
              .param("id", UUID.randomUUID())
              .param("subject", subject)
              .query(MemberIdentity.class)
              .optional();
      if (created.isPresent()) return new MemberRegistration(created.get(), true);
      var existing =
          jdbc.sql(
                  """
          SELECT id,role,status,security_version FROM app.member
          WHERE provider='KAKAO' AND provider_subject=:subject
          """)
              .param("subject", subject)
              .query(MemberIdentity.class)
              .optional();
      if (existing.isPresent()) return new MemberRegistration(existing.get(), false);
    }
    throw new IllegalStateException("회원 등록 상태를 확인하지 못했습니다.");
  }

  public Optional<MemberIdentity> createAdministrator(String loginId, String actor) {
    var created =
        jdbc.sql(
                """
        INSERT INTO app.member(id,provider,provider_subject,role)
        VALUES (:id,'ADMIN',:login,'ADMIN')
        ON CONFLICT(provider,provider_subject) DO NOTHING
        RETURNING id,role,status,security_version
        """)
            .param("id", UUID.randomUUID())
            .param("login", loginId)
            .query(MemberIdentity.class)
            .optional();
    created.ifPresent(
        member -> recordSecurityChange(member.id(), "ACTIVE:ADMIN", "관리자 계정 생성", actor));
    return created;
  }

  public Optional<MemberIdentity> findAdministrator(String loginId) {
    return jdbc.sql(
            """
        SELECT id,role,status,security_version FROM app.member
        WHERE provider='ADMIN' AND provider_subject=:login
        """)
        .param("login", loginId)
        .query(MemberIdentity.class)
        .optional();
  }

  public long countExcludingWithdrawn() {
    return jdbc.sql(
            "SELECT count(*) FROM app.member WHERE provider='KAKAO' AND status<>'WITHDRAWN'")
        .query(Long.class)
        .single();
  }

  public Optional<MemberIdentity> find(UUID id) {
    return jdbc.sql("SELECT id,role,status,security_version FROM app.member WHERE id=:id")
        .param("id", id)
        .query(MemberIdentity.class)
        .optional();
  }

  public void changeSecurity(UUID id, String role, String status, String reason, String actor) {
    int count =
        jdbc.sql(
                """
        UPDATE app.member SET role=:role,status=:status,security_version=security_version+1,
          provider_subject=CASE WHEN :status='WITHDRAWN' THEN NULL ELSE provider_subject END
        WHERE id=:id AND status<>'WITHDRAWN'
        """)
            .param("id", id)
            .param("role", role)
            .param("status", status)
            .update();
    if (count != 1) throw new IllegalArgumentException("변경할 회원을 찾을 수 없습니다.");
    recordSecurityChange(id, status + ":" + role, reason, actor);
  }

  private void recordSecurityChange(UUID id, String action, String reason, String actor) {
    jdbc.sql(
            "INSERT INTO app.member_security_history(member_id,action,reason,actor_reference) VALUES (:id,:action,:reason,:actor)")
        .param("id", id)
        .param("action", action)
        .param("reason", reason)
        .param("actor", actor)
        .update();
  }
}
