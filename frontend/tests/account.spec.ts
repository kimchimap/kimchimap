import { expect, test } from "@playwright/test";

test("회원 탈퇴는 확인과 서버 응답 뒤에만 완료하고 세션을 정리한다", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({
      json: { accessToken: "test-access", tokenType: "Bearer" },
    }),
  );
  let attempts = 0;
  await page.route("**/api/v1/members/me", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { id: "test-account", role: "USER" } });
    expect(route.request().method()).toBe("DELETE");
    expect(route.request().headers().authorization).toBe("Bearer test-access");
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 503, json: { code: "TEST_FAILURE" } })
      : route.fulfill({ status: 204 });
  });
  await page.goto("/mypage/account");
  const withdraw = page.getByRole("button", { name: "회원 탈퇴", exact: true });
  await expect(withdraw).toBeDisabled();
  await page.getByRole("checkbox").check();
  await withdraw.click();
  const dialog = page.getByRole("dialog", { name: "탈퇴할까요?" });
  await expect(dialog).toContainText("되돌릴 수 없어요");
  // 팝업 안에서는 초점이 두 단추 사이만 돈다.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((element) =>
      element.contains(document.activeElement),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(withdraw).toBeFocused();
  expect(attempts).toBe(0);
  await withdraw.click();
  await dialog.getByRole("button", { name: "회원 탈퇴" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "처리됐는지 확인하지 못했어요",
  );
  expect(attempts).toBe(1);
  await withdraw.click();
  await dialog.getByRole("button", { name: "회원 탈퇴" }).click();
  await expect(page.getByRole("heading", { name: "탈퇴했어요" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "처음으로 돌아가기" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "회원 메뉴" })
      .getByRole("link", { name: "로그인", exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});
