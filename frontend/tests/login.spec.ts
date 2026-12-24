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
  await expect(login.locator("svg")).toBeVisible();
  await login.focus();
  await expect(login).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
  await page.getByRole("link", { name: "국산김치맵 소개 보기" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "국산 김치를 쓰는 식당을",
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
  // 지도 검색은 로그인한 요청이라, 통제된 토큰으로는 실제 서버에 보내지 않는다.
  await page.route("**/api/v1/restaurants/search", (route) =>
    route.fulfill({ json: { items: [], truncated: false } }),
  );
  await page.goto("/auth/complete");
  await expect(page).toHaveURL("/");
  // 로그인하고 처음 보는 지도에는 튜토리얼이 뜬다. 이때까지 브라우저 저장소에 남긴 것이 없다.
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(refreshes).toBe(1);
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length]),
  ).toEqual([0, 0]);
  await page.getByRole("button", { name: "건너뛰기" }).click();
  // 튜토리얼을 봤다는 표시만 남고, 토큰이나 회원 정보는 남지 않는다.
  expect(
    await page.evaluate(() => [
      Object.entries(localStorage),
      sessionStorage.length,
    ]),
  ).toEqual([[["km-tutorial-seen", "1"]], 0]);
  await openMemberMenu(page);
  await expect(
    page.getByRole("button", { name: "로그아웃", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "로그인", exact: true }),
  ).toBeVisible();
  // 로그아웃하면 첫 화면이 지도에서 소개로 바뀐다.
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "국산 김치를 쓰는 식당을",
  );
});

test("좁은 화면에서는 회원 메뉴를 단추 하나로 접고 키보드로 여닫는다", async ({
  page,
}) => {
  await signIn(page, "ADMIN");
  await page.route("**/api/v1/likes?*", (route) =>
    route.fulfill({ json: { items: [] } }),
  );
  await page.goto("/mypage/account");
  const nav = page.getByRole("navigation", { name: "회원 메뉴" });
  const toggle = nav.getByRole("button", { name: "메뉴", exact: true });
  const narrow = (page.viewportSize()?.width ?? 0) <= 640;
  if (!narrow) {
    // 넓은 화면의 머리글은 그대로 펼쳐져 있다.
    await expect(nav.getByRole("link", { name: "랭킹" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "마이페이지" })).toBeVisible();
    await expect(toggle).toHaveCount(0);
    return;
  }
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "마이페이지" })).toBeHidden();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const name of ["랭킹", "마이페이지"])
    await expect(nav.getByRole("link", { name, exact: true })).toBeVisible();
  await expect(
    nav.getByRole("button", { name: "로그아웃", exact: true }),
  ).toBeVisible();
  await nav.getByText("관리", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "가게 매칭" })).toBeVisible();
  const box = await nav.getByRole("link", { name: "마이페이지" }).boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await noSidewaysScroll(page);
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await nav.getByRole("link", { name: "마이페이지" }).click();
  await expect(page).toHaveURL("/mypage");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("로그인하지 않고 회원 화면에 오면 로그인 단추를 준다", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { code: "TEST_NO_SESSION" } }),
  );
  // 마이페이지로 합치기 전의 주소로 와도 같은 탭으로 옮겨 간다.
  await page.goto("/reports");
  await expect(page).toHaveURL("/mypage/reports");
  await expect(
    page.getByRole("heading", {
      name: "로그인한 뒤 마이페이지를 볼 수 있어요",
    }),
  ).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("link", { name: "로그인", exact: true })
    .click();
  await expect(page).toHaveURL("/login");
});
