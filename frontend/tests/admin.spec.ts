import { expect, test, type Page } from "@playwright/test";
import { noSidewaysScroll, openMemberMenu, signIn } from "./member";

const restaurant = {
  id: "test-shop",
  version: 3,
  snapshot: {
    name: "테스트 가상 김치찌개",
    address: "테스트 주소",
    businessStatus: "CLOSED",
    phone: "",
  },
  corrections: [],
};

async function mockAdmin(page: Page) {
  await signIn(page, "ADMIN");
  await page.route("**/api/v1/admin/overview", (route) =>
    route.fulfill({
      json: {
        reports: { count: 12, oldestCreatedAt: "2026-12-09T01:00:00Z" },
        informationReports: { count: 0 },
        pendingMatches: 5,
      },
    }),
  );
  await page.route("**/api/v1/admin/reports?*", (route) =>
    route.fulfill({ json: { items: [], totalCount: 0 } }),
  );
  await page.route("**/api/v1/admin/restaurants?*", (route) =>
    route.fulfill({
      json: {
        truncated: false,
        items: [
          {
            id: "test-shop",
            name: "테스트 가상 김치찌개",
            address: "테스트 주소",
            businessStatus: "CLOSED",
          },
        ],
      },
    }),
  );
  await page.route("**/api/v1/admin/restaurants/test-shop", (route) =>
    route.fulfill({ json: restaurant }),
  );
}

test("관리 홈에서 할 일과 관리 메뉴를 거쳐 다른 관리 화면으로 간다", async ({
  page,
}) => {
  await mockAdmin(page);
  await page.goto("/admin");
  await expect(
    page.getByRole("link", { name: /검토 대기 제보/ }),
  ).toContainText("12건");
  await noSidewaysScroll(page);
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  if (wide) {
    const side = page.getByRole("navigation", { name: "관리 메뉴" });
    await expect(side.getByRole("link")).toHaveCount(8);
    await expect(
      page.getByRole("navigation", { name: "회원 메뉴" }),
    ).toHaveCount(0);
    await side.getByRole("link", { name: /제보 검수/ }).click();
    await expect(page.getByText("고른 제보가 없어요.")).toBeVisible();
  } else {
    const menu = await openMemberMenu(page);
    await menu.getByText("관리", { exact: true }).click();
    await menu.getByRole("link", { name: "제보 검수" }).click();
    await expect(
      page.getByRole("link", { name: "관리 홈으로 돌아가기" }),
    ).toBeVisible();
  }
  await expect(page).toHaveURL("/admin/reports");
  await expect(page.getByText("검토할 제보가 없어요.")).toBeVisible();
  await noSidewaysScroll(page);
});

test("가게 정보 정정은 이름으로 폐업한 가게까지 찾아 연다", async ({
  page,
}) => {
  await mockAdmin(page);
  await page.goto("/admin/restaurants");
  await page.getByLabel("가게 이름").fill("김치찌개");
  await page.getByRole("button", { name: "찾기", exact: true }).click();
  await expect(page.getByText("찾은 가게 1곳")).toBeVisible();
  await noSidewaysScroll(page);
  await page.getByRole("link", { name: /테스트 가상 김치찌개/ }).click();
  await expect(page).toHaveURL("/admin/restaurants/test-shop");
  await expect(page.getByLabel("영업 상태")).toHaveValue("CLOSED");
  await page.getByRole("button", { name: "가게 정보 정정 반영" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "빨갛게 표시한 곳을 확인해 주세요",
  );
  await noSidewaysScroll(page);
});

test("일반 회원이 관리 화면 주소로 들어와도 관리 자료를 요청하지 않는다", async ({
  page,
}) => {
  let requested = 0;
  await page.route("**/api/v1/admin/**", (route) => {
    requested += 1;
    return route.fulfill({ status: 403, json: {} });
  });
  await signIn(page);
  await page.goto("/admin");
  await expect(page.getByRole("alert")).toContainText("관리자만");
  await expect(page.getByRole("navigation", { name: "관리 메뉴" })).toHaveCount(
    0,
  );
  expect(requested).toBe(0);
});
