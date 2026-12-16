import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { otpQr } from "./otpQr";

const uri = (loginId: string) =>
  `otpauth://totp/%EA%B5%AD%EC%82%B0%EA%B9%80%EC%B9%98%EB%A7%B5:${loginId}?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=%EA%B5%AD%EC%82%B0%EA%B9%80%EC%B9%98%EB%A7%B5`;

describe("OTP 연결 QR", () => {
  it("QR 인식기로 읽어 확인한 모양을 그대로 그린다", () => {
    const modules = otpQr(uri("test-admin"));
    expect(modules).toHaveLength(53);
    expect(modules.every((row) => row.length === 53)).toBe(true);
    const drawn = modules
      .map((row) => row.map((dark) => (dark ? "1" : "0")).join(""))
      .join("\n");
    expect(createHash("sha256").update(drawn).digest("hex")).toBe(
      "53d7e96f4aaa989466c53506e921ba41647529d0191e80343eea59832e6b0dde",
    );
  });

  it("가장 긴 아이디까지 담고 넘치면 잘라 그리지 않는다", () => {
    expect(otpQr(uri("a".repeat(40)))).toHaveLength(53);
    expect(() => otpQr("a".repeat(231))).toThrow("너무 길어요");
  });
});
