import { createHmac } from "node:crypto";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** 휴대전화의 OTP 앱 대신 인증번호를 만든다(RFC 6238). ahead는 앞당길 30초 구간 수다. */
export function oneTimeCode(secret: string, ahead = 0): string {
  const bits = [...secret]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)),
  );
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const hash = createHmac("sha1", key).update(step).digest();
  const value = hash.readUInt32BE(hash[hash.length - 1]! & 15) & 0x7fffffff;
  return String(value % 1_000_000).padStart(6, "0");
}
