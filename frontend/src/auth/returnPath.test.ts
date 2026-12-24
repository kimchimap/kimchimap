import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { rememberReturnPath, takeReturnPath } from "./returnPath";

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.useRealTimers());

it("로그인을 누른 화면을 한 번만 돌려준다", () => {
  rememberReturnPath("/reports/new?placeId=1&name=%EA%B0%80%EA%B2%8C");
  expect(takeReturnPath()).toBe(
    "/reports/new?placeId=1&name=%EA%B0%80%EA%B2%8C",
  );
  expect(takeReturnPath()).toBeUndefined();
});

it("오래된 기억은 쓰지 않는다", () => {
  vi.useFakeTimers();
  rememberReturnPath("/likes");
  vi.advanceTimersByTime(10 * 60 * 1000 + 1);
  expect(takeReturnPath()).toBeUndefined();
});

it("바깥 주소나 로그인 화면으로는 돌려보내지 않는다", () => {
  for (const path of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "/login",
    "/auth/complete",
    "likes",
  ]) {
    rememberReturnPath(path);
    expect(takeReturnPath()).toBeUndefined();
  }
  sessionStorage.setItem("km-login-return", "{broken");
  expect(takeReturnPath()).toBeUndefined();
  sessionStorage.setItem("km-login-return", JSON.stringify({ path: 3 }));
  expect(takeReturnPath()).toBeUndefined();
});
