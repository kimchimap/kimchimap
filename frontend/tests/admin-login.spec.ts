import { expect, test, type Page } from "@playwright/test";
import { noSidewaysScroll } from "./member";

const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const otpUri = `otpauth://totp/test:test-admin?secret=${secret}&issuer=test`;

async function serve(page: Page, accepted: Record<string, string>) {
  let signedIn = false;
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) =>
    signedIn
      ? route.fulfill({
          json: { accessToken: "test-access", tokenType: "Bearer" },
        })
      : route.fulfill({ status: 401, json: { code: "TEST_NO_SESSION" } }),
  );
  await page.route("**/api/v1/members/me", (route) =>
    route.fulfill({ json: { id: "test-admin", role: "ADMIN" } }),
  );
  await page.route("**/api/v1/admin/overview", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.route("**/api/v1/auth/admin/password", (route) =>
    route.fulfill({ json: { challenge: "c".repeat(43), ...accepted } }),
  );
  await page.route("**/api/v1/auth/admin/code", (route) => {
    if (route.request().postDataJSON().code !== "123456")
      return route.fulfill({
        status: 401,
        json: { code: "ADMIN_CODE_INVALID" },
      });
    signedIn = true;
    return route.fulfill({ status: 204 });
  });
}

async function passPassword(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("아이디").fill("test-admin");
  await page.getByLabel("비밀번호").fill("test-password");
  await page.keyboard.press("Enter");
}

test("첫 관리자 로그인에서 OTP를 연결하고 관리 홈으로 간다", async ({
  page,
}) => {
  await serve(page, { otpSecret: secret, otpUri });
  await passPassword(page);
  await expect(
    page.getByRole("heading", { name: "Google OTP 연결" }),
  ).toBeFocused();
  const qr = page.getByRole("img", { name: "Google OTP 연결 QR 코드" });
  await expect(qr).toBeVisible();
  expect((await qr.boundingBox())?.width).toBeGreaterThanOrEqual(200);
  const open = page.getByRole("link", {
    name: "이 휴대전화의 OTP 앱에서 열기",
  });
  if ((page.viewportSize()?.width ?? 0) <= 640)
    await expect(open).toBeVisible();
  else await expect(open).toBeHidden();
  await noSidewaysScroll(page);
  await page.getByLabel("인증번호").fill("000000");
  await page.getByRole("button", { name: "연결하고 로그인" }).click();
  await expect(page.getByText(/인증번호가 맞지 않아요/)).toBeVisible();
  await page.getByLabel("인증번호").fill("123456");
  await page.getByRole("button", { name: "연결하고 로그인" }).click();
  await expect(page).toHaveURL("/admin");
  await expect(page.getByRole("heading", { name: "관리 홈" })).toBeVisible();
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
});

test("연결한 뒤에는 인증번호만 묻고 처음부터 다시 할 수 있다", async ({
  page,
}) => {
  await serve(page, {});
  await passPassword(page);
  await expect(
    page.getByRole("heading", { name: "인증번호 확인" }),
  ).toBeVisible();
  await expect(page.locator(".otp-link")).toHaveCount(0);
  await noSidewaysScroll(page);
  await page.getByRole("link", { name: "처음부터 다시 로그인" }).click();
  await expect(page.getByLabel("비밀번호")).toHaveValue("");
});
