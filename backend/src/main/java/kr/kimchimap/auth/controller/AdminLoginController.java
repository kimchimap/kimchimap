package kr.kimchimap.auth.controller;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import kr.kimchimap.auth.service.AdminLoginService;
import kr.kimchimap.auth.service.AuthCookies;
import kr.kimchimap.auth.service.SessionService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AdminLoginController {
  public record PasswordRequest(
      @NotBlank @Size(max = 40) String loginId, @NotBlank @Size(max = 72) String password) {
    @Override
    public String toString() {
      return "PasswordRequest[비공개]";
    }
  }

  public record CodeRequest(
      @NotNull @Pattern(regexp = "[A-Za-z0-9_-]{43}") String challenge,
      @NotNull @Pattern(regexp = "[0-9]{6}") String code) {
    @Override
    public String toString() {
      return "CodeRequest[비공개]";
    }
  }

  /** otpSecret과 otpUri는 OTP를 처음 연결할 때만 내려간다. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public record PasswordResponse(@NotNull String challenge, String otpSecret, String otpUri) {
    @Override
    public String toString() {
      return "PasswordResponse[비공개]";
    }
  }

  private final AdminLoginService logins;
  private final SessionService sessions;
  private final AuthCookies cookies;

  public AdminLoginController(
      AdminLoginService logins, SessionService sessions, AuthCookies cookies) {
    this.logins = logins;
    this.sessions = sessions;
    this.cookies = cookies;
  }

  @PostMapping("/api/v1/auth/admin/password")
  public PasswordResponse password(
      @Valid @RequestBody PasswordRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    response.setHeader("Cache-Control", "no-store");
    var accepted = logins.verifyPassword(body.loginId(), body.password(), request.getRemoteAddr());
    return new PasswordResponse(accepted.challenge(), accepted.otpSecret(), accepted.otpUri());
  }

  @PostMapping("/api/v1/auth/admin/code")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void code(
      @Valid @RequestBody CodeRequest body,
      HttpServletRequest request,
      HttpServletResponse response) {
    var issued = logins.verifyCode(body.challenge(), body.code(), request.getRemoteAddr());
    sessions.logout(cookies.read(request));
    cookies.set(response, issued);
  }
}
