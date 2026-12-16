import { expect, test } from "@playwright/test";
import { noSidewaysScroll, openMemberMenu, signIn } from "./member";

test("로그인 안내는 서버 OAuth 진입 경로와 키보드 동선을 제공한다", async ({
  page,
}) => {
  await page.goto("/login?error=failed");
  await expect(
    page.getByRole("heading", { name: "국산김치맵 로그인" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("로그인하지 못했어요");
  const login = page.getByRole("link", { name: "카카오로 로그인" });
  await expect(login).toHaveAttribute("href", "/api/v1/auth/login/kakao");
  await login.focus();
  await expect(login).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.getByRole("link", { name: "로그인 없이 둘러보기" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "우리 동네 김치",
  );
});

test("통제된 인증 응답으로 복구하고 로그아웃한다", async ({ page }) => {
  let refreshes = 0;
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) => {
    refreshes += 1;
    expect(route.request().headers()["x-csrf-token"]).toBe("test-csrf");
    return route.fulfill({
      json: { accessToken: "test-browser-token", tokenType: "Bearer" },
    });
  });
  await page.route("**/api/v1/members/me", (route) => {
    expect(route.request().headers().authorization).toBe(
      "Bearer test-browser-token",
    );
    return route.fulfill({ json: { id: "test-browser-member", role: "USER" } });
  });
  await page.route("**/api/v1/auth/logout", (route) =>
    route.fulfill({ status: 204 }),
  );
  await page.goto("/auth/complete");
  await expect(page).toHaveURL("/");
  await openMemberMenu(page);
  await expect(
    page.getByRole("button", { name: "로그아웃", exact: true }),
  ).toBeVisible();
  expect(refreshes).toBe(1);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "로그인", exact: true }),
  ).toBeVisible();
});

test("좁은 화면에서는 회원 메뉴를 단추 하나로 접고 키보드로 여닫는다", async ({
  page,
}) => {
  await signIn(page, "ADMIN");
  await page.route("**/api/v1/information-reports?*", (route) =>
    route.fulfill({ json: { items: [], totalCount: 0 } }),
  );
  await page.goto("/account");
  const nav = page.getByRole("navigation", { name: "회원 메뉴" });
  const toggle = nav.getByRole("button", { name: "메뉴", exact: true });
  const narrow = (page.viewportSize()?.width ?? 0) <= 640;
  if (!narrow) {
    // 넓은 화면의 머리글은 그대로 펼쳐져 있다.
    await expect(nav.getByRole("link", { name: "내 제보" })).toBeVisible();
    await expect(toggle).toHaveCount(0);
    return;
  }
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "내 제보" })).toBeHidden();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const name of ["계정 관리", "내 제보", "내 신고", "좋아요"])
    await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "로그아웃", exact: true }),
  ).toBeVisible();
  await nav.getByText("관리", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "가게 매칭" })).toBeVisible();
  const box = await nav.getByRole("link", { name: "내 제보" }).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await noSidewaysScroll(page);
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await nav.getByRole("link", { name: "내 신고" }).click();
  await expect(page).toHaveURL("/information-reports");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("로그인하지 않고 회원 화면에 오면 로그인 단추를 준다", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { code: "TEST_NO_SESSION" } }),
  );
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "로그인한 뒤 이용해 주세요" }),
  ).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { name: "로그인", exact: true })
    .click();
  await expect(page).toHaveURL("/login");
});
