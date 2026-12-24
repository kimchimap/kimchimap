package kr.kimchimap.member.repository;

import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.member.dto.MemberIdentity;
import kr.kimchimap.member.dto.MemberProfile;
import kr.kimchimap.member.dto.MemberRegistration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class MemberRepository {
  public record ProfileState(String provider, boolean completed) {}

  private static final String IDENTITY =
      "id,role,status,security_version,(nickname IS NOT NULL OR provider='ADMIN') AS registered";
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
          RETURNING %s
          """
                      .formatted(IDENTITY))
              .param("id", UUID.randomUUID())
              .param("subject", subject)
              .query(MemberIdentity.class)
              .optional();
      if (created.isPresent()) return new MemberRegistration(created.get(), true);
      var existing =
          jdbc.sql(
                  """
          SELECT %s FROM app.member
          WHERE provider='KAKAO' AND provider_subject=:subject
          """
                      .formatted(IDENTITY))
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
        RETURNING %s
        """
                    .formatted(IDENTITY))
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
        SELECT %s FROM app.member
        WHERE provider='ADMIN' AND provider_subject=:login
        """
                .formatted(IDENTITY))
        .param("login", loginId)
        .query(MemberIdentity.class)
        .optional();
  }

  public long countExcludingWithdrawn() {
    // 닉네임을 정하지 않은 계정은 아직 가입하지 않은 것으로 본다.
    return jdbc.sql(
            "SELECT count(*) FROM app.member WHERE provider='KAKAO' AND status<>'WITHDRAWN' AND nickname IS NOT NULL")
        .query(Long.class)
        .single();
  }

  public Optional<MemberIdentity> find(UUID id) {
    return jdbc.sql("SELECT " + IDENTITY + " FROM app.member WHERE id=:id")
        .param("id", id)
        .query(MemberIdentity.class)
        .optional();
  }

  public Optional<MemberProfile> findProfile(UUID id) {
    return jdbc.sql(
            "SELECT nickname,profile_media_id AS avatar_media_id FROM app.member WHERE id=:id AND status='ACTIVE'")
        .param("id", id)
        .query(MemberProfile.class)
        .optional();
  }

  public Optional<ProfileState> lockProfile(UUID id) {
    return jdbc.sql(
            """
        SELECT provider,profile_completed_at IS NOT NULL AS completed FROM app.member
        WHERE id=:id AND status='ACTIVE' FOR UPDATE
        """)
        .param("id", id)
        .query(ProfileState.class)
        .optional();
  }

  public void saveProfile(UUID id, String nickname, UUID avatarMediaId) {
    jdbc.sql(
            """
        UPDATE app.member SET nickname=:nickname,profile_media_id=:media,
          profile_completed_at=COALESCE(profile_completed_at,CURRENT_TIMESTAMP)
        WHERE id=:id AND status='ACTIVE'
        """)
        .param("id", id)
        .param("nickname", nickname)
        .param("media", avatarMediaId)
        .update();
  }

  /** 가입을 마친 적이 있는 계정이었는지 돌려준다. 탈퇴하면 닉네임과 프로필 사진 연결도 함께 지운다. */
  public boolean changeSecurity(UUID id, String role, String status, String reason, String actor) {
    var joined =
        jdbc.sql(
                """
        UPDATE app.member SET role=:role,status=:status,security_version=security_version+1,
          provider_subject=CASE WHEN :status='WITHDRAWN' THEN NULL ELSE provider_subject END,
          nickname=CASE WHEN :status='WITHDRAWN' THEN NULL ELSE nickname END,
          profile_media_id=CASE WHEN :status='WITHDRAWN' THEN NULL ELSE profile_media_id END
        WHERE id=:id AND status<>'WITHDRAWN'
        RETURNING (profile_completed_at IS NOT NULL OR provider='ADMIN')
        """)
            .param("id", id)
            .param("role", role)
            .param("status", status)
            .query(Boolean.class)
            .optional()
            .orElseThrow(() -> new IllegalArgumentException("변경할 회원을 찾을 수 없습니다."));
    recordSecurityChange(id, status + ":" + role, reason, actor);
    return joined;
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
