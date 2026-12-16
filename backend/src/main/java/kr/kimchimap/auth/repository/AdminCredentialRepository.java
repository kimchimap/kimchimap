package kr.kimchimap.auth.repository;

import java.util.Optional;
import java.util.UUID;
import kr.kimchimap.auth.dto.AdminCredential;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class AdminCredentialRepository {
  private final JdbcClient jdbc;

  public AdminCredentialRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public void create(UUID member, String passwordHash) {
    jdbc.sql("INSERT INTO app.admin_credential(member_id,password_hash) VALUES (:member,:hash)")
        .param("member", member)
        .param("hash", passwordHash)
        .update();
  }

  public Optional<AdminCredential> find(UUID member) {
    return jdbc.sql(
            "SELECT password_hash,otp_secret FROM app.admin_credential WHERE member_id=:member")
        .param("member", member)
        .query((row, index) -> new AdminCredential(row.getString(1), row.getBytes(2)))
        .optional();
  }

  public void changePassword(UUID member, String passwordHash) {
    jdbc.sql("UPDATE app.admin_credential SET password_hash=:hash WHERE member_id=:member")
        .param("member", member)
        .param("hash", passwordHash)
        .update();
  }

  public void unlinkOtp(UUID member) {
    jdbc.sql(
            "UPDATE app.admin_credential SET otp_secret=NULL,otp_last_step=NULL WHERE member_id=:member")
        .param("member", member)
        .update();
  }

  public boolean linkOtp(UUID member, byte[] secret, long step) {
    return jdbc.sql(
                """
            UPDATE app.admin_credential SET otp_secret=:secret,otp_last_step=:step
            WHERE member_id=:member AND otp_secret IS NULL
            """)
            .param("member", member)
            .param("secret", secret)
            .param("step", step)
            .update()
        == 1;
  }

  public boolean useStep(UUID member, long step) {
    return jdbc.sql(
                """
            UPDATE app.admin_credential SET otp_last_step=:step
            WHERE member_id=:member AND otp_last_step<:step
            """)
            .param("member", member)
            .param("step", step)
            .update()
        == 1;
  }
}
