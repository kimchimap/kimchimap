package kr.kimchimap.auth.dto;

public record AdminCredential(String passwordHash, byte[] otpSecret) {
  public boolean otpLinked() {
    return otpSecret != null;
  }

  @Override
  public String toString() {
    return "AdminCredential[비공개]";
  }
}
