import { expect, test } from "@playwright/test";
import { noSidewaysScroll, pixel } from "./member";

test("통제된 회원 화면에서 좋아요를 해제했다가 되돌리고 양식 안에서 비공개 사진을 올린다", async ({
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
  await page.route("**/api/v1/members/me", (route) =>
    route.fulfill({ json: { id: "test-member", role: "USER" } }),
  );
  let saved = true;
  await page.route("**/api/v1/likes?*", (route) =>
    route.fulfill({
      json: {
        items: saved
          ? [
              {
                restaurantId: "test-restaurant",
                name: "가상 테스트 좋아요 업소",
                address: "테스트 주소",
              },
            ]
          : [],
      },
    }),
  );
  await page.route("**/api/v1/likes/test-restaurant", (route) => {
    if (route.request().method() === "DELETE") {
      saved = false;
      return route.fulfill({ status: 204 });
    }
    if (route.request().method() === "PUT") {
      saved = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: { saved } });
  });
  await page.route("**/api/v1/restaurants/test-restaurant/likes", (route) =>
    route.fulfill({ json: { count: saved ? 1 : 0 } }),
  );
  await page.goto("/mypage");
  await expect(
    page.getByRole("link", { name: "가상 테스트 좋아요 업소" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "좋아요 해제" }).click();
  await expect(page.getByText(/아직 좋아요한 가게가 없어요/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "지도에서 가게 찾기" }),
  ).toBeVisible();
  const toast = page
    .getByRole("status")
    .filter({ hasText: "좋아요를 해제했어요." });
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "되돌리기" }).click();
  await expect(
    page.getByRole("link", { name: "가상 테스트 좋아요 업소" }),
  ).toBeVisible();
  await expect(toast).toHaveCount(0);
  expect(saved).toBe(true);

  await page.route("**/api/v1/restaurants/test-restaurant", (route) =>
    route.fulfill({
      json: { id: "test-restaurant", name: "가상 테스트 좋아요 업소" },
    }),
  );
  let uploads = 0;
  await page.route("**/api/v1/media", (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-access");
    expect(route.request().headers()["content-type"]).toContain(
      "multipart/form-data",
    );
    uploads++;
    return route.fulfill({
      status: 201,
      json: {
        id: `test-media-${uploads}`,
        contentType: "image/png",
        size: 10,
        width: 1,
        height: 1,
      },
    });
  });
  await page.route("**/api/v1/media/test-media-*", (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  await page.goto("/information-reports/new?restaurantId=test-restaurant");
  await expect(page.getByRole("heading", { name: "증빙 사진" })).toBeVisible();
  for (const order of [1, 2, 3]) {
    await page.getByLabel("사진 고르기").setInputFiles({
      name: `test-proof-${order}.png`,
      mimeType: "image/png",
      buffer: Buffer.from("test-controlled-upload"),
    });
    await expect(
      page.getByRole("img", { name: `${order}번째 사진` }),
    ).toBeVisible();
  }
  await expect(
    page.getByText(
      "사진 3장을 모두 올렸어요. 다른 사진을 올리려면 올린 사진을 먼저 빼 주세요.",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("사진 고르기")).toHaveCount(0);
  await page.getByRole("button", { name: "3번째 사진 빼기" }).click();
  await expect(page.getByLabel("사진 고르기")).toBeFocused();
  expect(uploads).toBe(3);
  await noSidewaysScroll(page);
});
