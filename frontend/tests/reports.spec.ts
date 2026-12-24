import { expect, test } from "@playwright/test";
import { noSidewaysScroll, pixel, signIn } from "./member";

// 새 가게는 지도에서 검색해 고른 가게로만 제보한다.
const searchedPlace =
  "/reports/new?placeId=12345&name=" +
  encodeURIComponent("가상 테스트 & 보쌈") +
  "&address=" +
  encodeURIComponent("서울 테스트구 테스트로 2") +
  "&latitude=37.51&longitude=127.01&phone=02-123-4567";

for (const newShop of [false, true]) {
  test(`${newShop ? "검색으로 고른 새 가게" : "기존 가게"} 제보에서 응답 실패 후 중복 요청 키를 유지한다`, async ({
    page,
  }) => {
    await page.route("**/api/v1/auth/csrf", (route) =>
      route.fulfill({
        json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" },
      }),
    );
    await page.route("**/api/v1/auth/refresh", (route) =>
      route.fulfill({
        json: { accessToken: "test-access", tokenType: "Bearer" },
      }),
    );
    await page.route("**/api/v1/members/me", (route) =>
      route.fulfill({ json: { id: "test-member", role: "USER" } }),
    );
    await page.route("**/api/v1/restaurants/test-restaurant", (route) =>
      route.fulfill({
        json: {
          id: "test-restaurant",
          name: "가상 테스트 제보 업소",
          scopes: [],
        },
      }),
    );
    await page.route("**/api/v1/catalogs/ingredients", (route) =>
      route.fulfill({
        json: [{ id: "00000000-0000-4000-8000-000000000001", name: "배추" }],
      }),
    );
    await page.route("**/api/v1/catalogs/countries", (route) =>
      route.fulfill({
        json: [
          { code: "KR", name: "대한민국" },
          { code: "CN", name: "중국" },
        ],
      }),
    );
    await page.route("**/api/v1/media", (route) =>
      route.fulfill({ status: 201, json: { id: "test-photo" } }),
    );
    await page.route("**/api/v1/media/test-photo", (route) =>
      route.fulfill({ contentType: "image/png", body: pixel }),
    );
    const keys: string[] = [];
    await page.route("**/api/v1/reports", (route) => {
      keys.push(route.request().headers()["idempotency-key"]!);
      if (newShop) {
        expect(route.request().postDataJSON().restaurantId).toBeUndefined();
        expect(route.request().postDataJSON().newRestaurant).toMatchObject({
          placeId: "12345",
          name: "가상 테스트 & 보쌈",
          address: "서울 테스트구 테스트로 2",
          latitude: 37.51,
          longitude: 127.01,
        });
      }
      expect(route.request().postDataJSON()).toMatchObject({
        usage: "SIDE_DISH",
        publicationConsent: true,
        claims: [{ classification: "DOMESTIC" }],
      });
      return route.fulfill({ status: 503, json: { code: "TEST_FAILURE" } });
    });
    await page.goto(
      newShop ? searchedPlace : "/reports/new?restaurantId=test-restaurant",
    );
    if (newShop) {
      // 새 가게는 검색으로 고른 가게만 받으므로 이름과 주소를 적는 칸이 없다.
      await expect(
        page.getByRole("heading", { name: "가상 테스트 & 보쌈" }),
      ).toBeVisible();
      await expect(page.getByLabel("가게 이름")).toHaveCount(0);
    }
    await page.getByLabel("메뉴 또는 제공 품목 이름").fill("테스트 반찬 김치");
    await page.getByLabel("표시판을 실제 확인한 날짜").fill("2026-09-01");
    await page
      .getByLabel("식재료", { exact: true })
      .selectOption("00000000-0000-4000-8000-000000000001");
    await page.getByLabel("원산지 구분").selectOption("DOMESTIC");
    await page.getByLabel("표시판 원문").fill("배추: 국내산");
    await expect(page.getByLabel("기존 품목 선택")).toHaveCount(0);
    // 사진은 고르는 즉시 올라가고 올린 사진 칸에 미리보기가 보인다.
    await page.getByLabel("사진 고르기").setInputFiles({
      name: "test-proof.png",
      mimeType: "image/png",
      buffer: Buffer.from("controlled-test-image"),
    });
    await expect(page.getByRole("img", { name: "1번째 사진" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "1번째 사진 빼기" }),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /공개하는 데 동의/ }).check();
    await page.getByRole("button", { name: "제보 제출", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText("목록을 확인");
    await page.getByRole("button", { name: "제보 제출", exact: true }).click();
    await expect.poll(() => keys.length).toBe(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    await page.getByLabel("표시판 원문").fill("배추: 대한민국");
    await page.getByRole("button", { name: "제보 제출", exact: true }).click();
    await expect.poll(() => keys.length).toBe(3);
    expect(keys[2]).not.toBe(keys[1]);
    await noSidewaysScroll(page);
  });
}

test("빈 제보는 보내지 않고 칸마다 오류를 알리며, 적던 제보를 두고 나가기 전에 묻는다", async ({
  page,
}) => {
  await signIn(page);
  await page.route("**/api/v1/catalogs/ingredients", (route) =>
    route.fulfill({
      json: [
        { id: "00000000-0000-4000-8000-000000000001", name: "배추" },
        { id: "00000000-0000-4000-8000-000000000002", name: "고춧가루" },
      ],
    }),
  );
  await page.route("**/api/v1/catalogs/countries", (route) =>
    route.fulfill({ json: [{ code: "KR", name: "대한민국" }] }),
  );
  let sent = 0;
  await page.route("**/api/v1/reports", (route) => {
    sent++;
    return route.fulfill({ status: 201, json: { id: "test-report" } });
  });
  await page.goto(searchedPlace);
  await expect(
    page.getByRole("heading", { name: "가상 테스트 & 보쌈" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "제보 제출", exact: true }).click();
  const name = page.getByLabel("메뉴 또는 제공 품목 이름");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("메뉴나 품목 이름을 적어 주세요.")).toBeVisible();
  await expect(
    page.getByText("표시판 사진을 1장 이상 올려 주세요."),
  ).toBeVisible();
  await expect(
    page.getByText(
      "아직 채우지 않은 칸이 있어요. 표시된 칸을 확인하고 다시 제출해 주세요.",
    ),
  ).toBeVisible();
  expect(sent).toBe(0);

  // 같은 식재료는 두 번 고를 수 없다.
  await page
    .getByLabel("식재료", { exact: true })
    .selectOption("00000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "식재료 추가", exact: true }).click();
  await expect(
    page
      .getByLabel("식재료", { exact: true })
      .nth(1)
      .getByRole("option", { name: "배추" }),
  ).toBeDisabled();

  await name.fill("테스트 반찬 김치");
  await expect(name).not.toHaveAttribute("aria-invalid", "true");
  await page
    .getByRole("banner")
    .getByRole("link", { name: "국산김치맵" })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "작성하던 제보를 두고 나갈까요?",
  });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(name).toHaveValue("테스트 반찬 김치");
  await page
    .getByRole("banner")
    .getByRole("link", { name: "국산김치맵" })
    .click();
  await dialog.getByRole("button", { name: "나가기" }).click();
  await expect(page).toHaveURL("/");
  await noSidewaysScroll(page);
});

test("검색으로 고른 가게는 이름과 주소를 적지 않고 제보한다", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.route("**/api/v1/catalogs/ingredients", (route) =>
    route.fulfill({
      json: [{ id: "00000000-0000-4000-8000-000000000001", name: "배추" }],
    }),
  );
  await page.route("**/api/v1/catalogs/countries", (route) =>
    route.fulfill({ json: [{ code: "KR", name: "대한민국" }] }),
  );
  await page.route("**/api/v1/media", (route) =>
    route.fulfill({ status: 201, json: { id: "test-photo" } }),
  );
  await page.route("**/api/v1/media/test-photo", (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  const sent: unknown[] = [];
  await page.route("**/api/v1/reports", (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 503, json: { code: "TEST_FAILURE" } });
  });
  await page.goto(searchedPlace);
  await expect(
    page.getByRole("heading", { name: "가상 테스트 & 보쌈" }),
  ).toBeVisible();
  await expect(page.getByText("서울 테스트구 테스트로 2")).toBeVisible();
  await expect(page.getByLabel("가게 이름")).toHaveCount(0);
  await expect(page.getByLabel("가게 주소")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "카카오맵에서 이 가게 보기" }),
  ).toHaveAttribute("href", "https://place.map.kakao.com/12345");
  await page.screenshot({
    path: testInfo.outputPath("searched-place-report.png"),
    fullPage: true,
  });
  await page.getByLabel("메뉴 또는 제공 품목 이름").fill("테스트 반찬 김치");
  await page.getByLabel("표시판을 실제 확인한 날짜").fill("2026-09-01");
  await page
    .getByLabel("식재료", { exact: true })
    .selectOption("00000000-0000-4000-8000-000000000001");
  await page.getByLabel("원산지 구분").selectOption("DOMESTIC");
  await page.getByLabel("표시판 원문").fill("배추: 국내산");
  await page.getByLabel("사진 고르기").setInputFiles({
    name: "test-proof.png",
    mimeType: "image/png",
    buffer: Buffer.from("controlled-test-image"),
  });
  await expect(page.getByRole("img", { name: "1번째 사진" })).toBeVisible();
  await page.getByRole("checkbox", { name: /공개하는 데 동의/ }).check();
  await page.getByRole("button", { name: "제보 제출", exact: true }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({
    newRestaurant: {
      placeId: "12345",
      name: "가상 테스트 & 보쌈",
      address: "서울 테스트구 테스트로 2",
      latitude: 37.51,
      longitude: 127.01,
      phone: "02-123-4567",
    },
  });
  await noSidewaysScroll(page);
});

test("로그인하지 않고 가게를 골랐어도 로그인 뒤 그 가게 제보로 돌아온다", async ({
  page,
}) => {
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({ status: 401, json: { code: "UNAUTHENTICATED" } }),
  );
  await page.goto(searchedPlace);
  await page
    .getByRole("main")
    .getByRole("link", { name: "로그인", exact: true })
    .click();
  await expect(page).toHaveURL("/login");
  // 카카오 인가를 마치고 돌아온 것처럼 로그인 완료 화면으로 들어온다.
  await page.unroute("**/api/v1/auth/refresh");
  await signIn(page);
  await page.route("**/api/v1/catalogs/ingredients", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/catalogs/countries", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto("/auth/complete");
  await expect(
    page.getByRole("heading", { name: "가상 테스트 & 보쌈" }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get("placeId")).toBe("12345");
});

test("가게를 고르지 않고 제보 화면에 오면 지도로 보낸다", async ({ page }) => {
  await signIn(page);
  await page.goto("/reports/new");
  await expect(
    page.getByRole("heading", { name: "제보할 가게를 먼저 골라 주세요" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "지도로 가기" }).click();
  await expect(page).toHaveURL("/");
});

test("내 제보는 빈 상태 두 가지를 구분하고 상세에서 확인을 거쳐 철회한다", async ({
  page,
}) => {
  await signIn(page);
  await page.route("**/api/v1/catalogs/ingredients", (route) =>
    route.fulfill({
      json: [
        { id: "00000000-0000-4000-8000-000000000001", name: "배추" },
        { id: "00000000-0000-4000-8000-000000000002", name: "고춧가루" },
      ],
    }),
  );
  await page.route("**/api/v1/catalogs/countries", (route) =>
    route.fulfill({
      json: [
        { code: "KR", name: "대한민국" },
        { code: "CN", name: "중국" },
      ],
    }),
  );
  let state = "PENDING";
  await page.route("**/api/v1/reports?*", (route) => {
    const wanted = new URL(route.request().url()).searchParams.get("state");
    return route.fulfill({
      json: {
        items:
          wanted && wanted !== state
            ? []
            : [
                {
                  id: "test-report",
                  restaurantName: "가상 테스트 가게",
                  state,
                  createdAt: "2026-12-15T06:24:00Z",
                },
              ],
      },
    });
  });
  await page.route("**/api/v1/media/test-photo", (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  await page.route("**/api/v1/restaurants/test-restaurant", (route) =>
    route.fulfill({
      json: { id: "test-restaurant", name: "가상 테스트 가게", scopes: [] },
    }),
  );
  await page.route("**/api/v1/reports/test-report", (route) =>
    route.fulfill({
      json: {
        id: "test-report",
        restaurantId: "test-restaurant",
        restaurantName: "가상 테스트 가게",
        restaurantAddress: "테스트 주소",
        state,
        version: state === "PENDING" ? 1 : 2,
        createdAt: "2026-12-15T06:24:00Z",
        submission: {
          restaurantId: "test-restaurant",
          scopeName: "테스트 반찬 김치",
          usage: "SIDE_DISH",
          observedOn: "2026-12-12",
          claims: [
            {
              ingredientId: "00000000-0000-4000-8000-000000000001",
              classification: "DOMESTIC",
              components: [{ kind: "DOMESTIC", countryCode: "KR" }],
              originalExpression: "배추: 국내산",
            },
            {
              ingredientId: "00000000-0000-4000-8000-000000000002",
              classification: "IMPORTED_SPECIFIED",
              components: [{ kind: "IMPORTED_SPECIFIED", countryCode: "CN" }],
              originalExpression: "고춧가루: 중국산",
            },
          ],
          mediaIds: ["test-photo"],
          publicationConsent: true,
        },
        reviews: [],
      },
    }),
  );
  let withdrawals = 0;
  await page.route("**/api/v1/reports/test-report/withdraw", (route) => {
    withdrawals++;
    expect(route.request().postDataJSON()).toEqual({
      expectedVersion: 1,
      reason: "잘못 올렸어요",
    });
    state = "WITHDRAWN";
    return route.fulfill({ json: { id: "test-report", state, version: 2 } });
  });

  await page.goto("/mypage/reports");
  await page.getByLabel("제보 상태").selectOption("APPROVED");
  await expect(
    page.getByRole("heading", { name: "‘승인’ 상태인 제보가 없어요" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "전체 보기" }).click();
  const row = page.getByRole("link", { name: /가상 테스트 가게/ });
  await expect(row).toContainText("검토 대기");
  await expect(row).toContainText("제보한 날 2026. 12. 15.");
  await row.click();

  await expect(
    page.getByRole("heading", { name: "가상 테스트 가게" }),
  ).toBeVisible();
  await expect(page.getByText("테스트 주소")).toBeVisible();
  await expect(
    page.getByText(/관리자가 표시판 사진과 내용을 확인하고 있어요/),
  ).toBeVisible();
  const cards = page.locator(".claim-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText("국내산");
  await expect(cards.nth(1)).toContainText("수입산, 국가 명시");
  await expect(cards.nth(1)).toContainText("중국");
  await expect(cards.nth(1)).not.toHaveClass(/is-domestic/);
  await expect(
    page.getByRole("img", { name: "제출한 원산지 표시판 1" }),
  ).toBeVisible();

  const withdraw = page.getByRole("button", { name: "제보 철회", exact: true });
  await withdraw.click();
  await expect(page.getByText("철회하는 까닭을 적어 주세요.")).toBeVisible();
  await expect(page.getByLabel("철회 사유")).toBeFocused();
  await page.getByLabel("철회 사유").fill("잘못 올렸어요");
  await withdraw.click();
  const dialog = page.getByRole("dialog", { name: "제보를 철회할까요?" });
  await dialog.getByRole("button", { name: "그만두기" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(withdraw).toBeFocused();
  expect(withdrawals).toBe(0);
  await withdraw.click();
  await dialog.getByRole("button", { name: "철회하기" }).click();
  await expect(page.getByRole("status")).toContainText("제보를 철회했어요.");
  await expect(
    page.getByText("내가 철회한 제보예요. 더 고칠 수 없어요."),
  ).toBeVisible();
  await expect(withdraw).toHaveCount(0);
  expect(withdrawals).toBe(1);
  await noSidewaysScroll(page);
});

test("관리자 검수 충돌은 공개 성공으로 표시하지 않는다", async ({ page }) => {
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({
      json: { accessToken: "test-access", tokenType: "Bearer" },
    }),
  );
  await page.route("**/api/v1/members/me", (route) =>
    route.fulfill({ json: { id: "test-admin", role: "ADMIN" } }),
  );
  await page.route("**/api/v1/catalogs/*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/v1/restaurants/test-restaurant", (route) =>
    route.fulfill({ json: { id: "test-restaurant", scopes: [] } }),
  );
  await page.route("**/api/v1/admin/overview", (route) =>
    route.fulfill({ json: { reports: { count: 1 } } }),
  );
  await page.route("**/api/v1/admin/reports?*", (route) =>
    route.fulfill({ json: { items: [], totalCount: 0 } }),
  );
  await page.route("**/api/v1/admin/reports/test-report", (route) =>
    route.fulfill({
      json: {
        id: "test-report",
        version: 3,
        state: "PENDING",
        submission: {
          restaurantId: "test-restaurant",
          scopeName: "테스트 반찬 김치",
          usage: "SIDE_DISH",
          observedOn: "2026-09-01",
          claims: [],
          mediaIds: [],
        },
        reviews: [],
      },
    }),
  );
  await page.route("**/api/v1/admin/reports/test-report/reviews", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      expectedVersion: 3,
      kimchiReviewed: true,
      decision: "APPROVED",
      privacyReviewedMediaIds: [],
      reason: "테스트 표시판 확인",
    });
    return route.fulfill({
      status: 409,
      json: { code: "REPORT_VERSION_CONFLICT" },
    });
  });
  await page.goto("/admin/reports/test-report");
  await page.getByLabel("승인", { exact: true }).check();
  await page.getByRole("button", { name: "검수 결과 반영" }).click();
  const form = page.locator("form");
  await expect(form.getByRole("alert")).toContainText(
    "빨갛게 표시한 곳을 확인해 주세요",
  );
  await page
    .getByRole("checkbox", {
      name: "표시판의 원산지가 이 김치 품목과 용도에 해당하는지 확인했어요. (필수)",
    })
    .check();
  await page.getByLabel("검수 사유").fill("테스트 표시판 확인");
  await page.getByRole("button", { name: "검수 결과 반영" }).click();
  await page
    .getByRole("dialog", { name: "이 제보를 승인할까요?" })
    .getByRole("button", { name: "승인하기" })
    .click();
  await expect(form.getByRole("alert")).toContainText(
    "다른 관리자가 이 제보를 먼저 처리했어요",
  );
  await expect(page.getByText("검수 결과를 반영했어요.")).toHaveCount(0);
  await expect(page.getByLabel("검수 사유")).toHaveValue("테스트 표시판 확인");
  await expect(
    page.locator(".title-row").getByText("검토 대기", { exact: true }),
  ).toBeVisible();
  await noSidewaysScroll(page);
});
