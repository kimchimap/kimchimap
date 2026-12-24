import { expect, type Page } from "@playwright/test";

export const nickname = "테스트김치";

// 통제된 인증 응답으로 가입을 마친 회원이나 관리자로 로그인한 상태를 만든다.
// 처음 지도를 열 때 뜨는 튜토리얼은 그것을 보는 검사에서만 남긴다.
export async function signIn(
  page: Page,
  role: "USER" | "ADMIN" = "USER",
  tutorial: "seen" | "new" = "seen",
) {
  if (tutorial === "seen")
    await page.addInitScript(() =>
      localStorage.setItem("km-tutorial-seen", "1"),
    );
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({
      json: { accessToken: "test-access", tokenType: "Bearer" },
    }),
  );
  await page.route("**/api/v1/members/me", (route) =>
    route.fulfill({
      json: { id: "test-member", role, registered: true, nickname },
    }),
  );
}

// 좁은 화면에서는 회원 메뉴가 메뉴 단추 안에 접혀 있다. 넓은 화면에서는 이미 펼쳐져 있다.
export async function openMemberMenu(page: Page) {
  const nav = page.getByRole("navigation", { name: "회원 메뉴" });
  await expect(
    nav
      .getByRole("button", { name: "메뉴", exact: true })
      .or(nav.getByRole("link", { name: "마이페이지" })),
  ).toBeVisible();
  const toggle = nav.getByRole("button", { name: "메뉴", exact: true });
  if (
    (await toggle.count()) &&
    (await toggle.getAttribute("aria-expanded")) !== "true"
  )
    await toggle.click();
  return nav;
}

export async function noSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
}

// 1×1 PNG. 비공개 사진 미리보기 응답으로 쓴다.
export const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);
