import { expect, test } from "@playwright/test";
import { noSidewaysScroll, signIn } from "./member";

test("지도 키 없이도 품목별 필터·목록·상세와 초점 복원을 사용한다", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.route("**/api/v1/catalogs/ingredients", (route) =>
    route.fulfill({
      json: [
        { id: "test-cabbage", name: "배추" },
        { id: "test-pepper", name: "고춧가루" },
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
  const requests: unknown[] = [];
  await page.route("**/api/v1/restaurants/search", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        items: [
          {
            id: "test-shop",
            name: "가상 테스트 지도 업소",
            address: "테스트 주소",
            latitude: 37.56,
            longitude: 126.97,
            distanceMeters: 100,
            markerIngredientIds: [
              "00000000-0000-4000-8000-000000000001",
              "00000000-0000-4000-8000-000000000002",
            ],
            matchedScopes: [
              {
                id: "scope",
                name: "테스트 반찬 김치",
                usage: "SIDE_DISH",
                groupIndex: 0,
              },
            ],
          },
        ],
        truncated: false,
      },
    });
  });
  await page.route("**/api/v1/restaurants/test-shop", (route) =>
    route.fulfill({
      json: {
        id: "test-shop",
        name: "가상 테스트 지도 업소",
        address: "테스트 주소",
        businessStatus: "OPEN",
        contact: {
          number: "0200000000",
          display: "02-0000-0000",
          sourceName: "테스트 출처",
        },
        scopes: [
          {
            id: "scope",
            name: "테스트 반찬 김치",
            usage: "SIDE_DISH",
            origins: [
              {
                ingredientId: "test-cabbage",
                ingredientName: "배추",
                selectedRecordId: "claim",
                claims: [
                  {
                    id: "claim",
                    classification: "DOMESTIC",
                    components: [{ kind: "DOMESTIC", countryName: "대한민국" }],
                    originalExpression: "테스트 배추 국내산",
                    evidenceKind: "SIGNBOARD_OBSERVATION",
                    sourceName: "테스트 출처",
                    observedAt: "2026-01-01T00:00:00Z",
                    observedPrecision: "DATE",
                    collectedAt: "2026-09-01T00:00:00Z",
                    freshness: "STALE",
                    approvedAt: "2026-09-03T15:00:00Z",
                    publicReference: "javascript:alert(1)",
                  },
                ],
              },
            ],
          },
          { id: "empty", name: "테스트 찌개 김치", usage: "STEW", origins: [] },
        ],
        designations: [],
      },
    }),
  );
  await page.route("**/api/v1/restaurants/test-shop/likes", (route) =>
    route.fulfill({ json: { count: 12 } }),
  );
  await page.route("**/api/v1/likes/test-shop", (route) =>
    route.fulfill({ json: { saved: false } }),
  );
  await page.goto("/");
  await expect(page.getByText("지도를 아직 연결하지 않았어요")).toBeVisible();
  await page.getByRole("button", { name: "국산 배추", exact: true }).click();
  await page.getByRole("button", { name: "둘 다 국산", exact: true }).click();
  await expect
    .poll(() =>
      requests.find(
        (request) =>
          (request as { groups?: { ingredients?: unknown[] }[] }).groups?.[0]
            ?.ingredients?.length === 2,
      ),
    )
    .toMatchObject({
      groups: [
        {
          ingredients: [
            {
              ingredientId: "00000000-0000-4000-8000-000000000001",
              mode: "DOMESTIC",
            },
            {
              ingredientId: "00000000-0000-4000-8000-000000000002",
              mode: "DOMESTIC",
            },
          ],
        },
      ],
    });
  const item = page.getByRole("button", { name: /가상 테스트 지도 업소/ });
  await item.click();
  await expect(
    page.getByRole("heading", { name: "가상 테스트 지도 업소", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("좋아요 12개")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "배추", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".origin-board.large .board-cell")).toHaveText([
    "배추 국내산",
  ]);
  await expect(page.getByText("현재 대표 근거", { exact: true })).toBeVisible();
  await expect(page.getByText("테스트 찌개 김치")).toHaveCount(0);
  await expect(page.getByText(/확인이 필요|검토 필요/)).toHaveCount(0);
  await expect(
    page.getByText("인증 날짜 (국산김치맵 제보 승인)"),
  ).toBeVisible();
  await expect(page.getByText("2026. 9. 4.", { exact: true })).toBeVisible();
  await expect(
    page.getByText("오래된 확인 정보", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "공개 근거 확인 (새 창)" }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: "전화 걸기" })).toHaveAttribute(
    "href",
    "tel:0200000000",
  );
  await page.screenshot({
    path: testInfo.outputPath("map-detail.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "목록으로 돌아가기" }).click();
  await expect(item).toBeFocused();
  await expect(page.getByRole("button", { name: "둘 다 국산" })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});

test("넓은 영역·검색 실패·지역 이동과 위치 권한 거부를 안내한다", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          _success: unknown,
          error: (value: { code: number }) => void,
        ) => error({ code: 1 }),
      },
    }),
  );
  await signIn(page);
  let fail = false;
  await page.route("**/api/v1/restaurants/search", (route) =>
    route.fulfill(
      fail
        ? { status: 503, json: {} }
        : { json: { items: [], zoomRequired: true, truncated: true } },
    ),
  );
  await page.goto("/");
  await expect(
    page.getByText(
      "찾는 범위가 너무 넓어요. 지도를 확대하거나 반경을 줄여 주세요.",
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "현재 위치 보기" }).click();
  await expect(page.getByText(/위치 권한이 꺼져 있어요/)).toBeVisible();
  fail = true;
  await page.getByLabel("기본 지역 선택").selectOption("부산");
  await expect(page.getByText(/가게를 불러오지 못했어요/)).toBeVisible();
});

test("처음 로그인해 지도를 열면 튜토리얼이 뜨고 목록 아래에서 다시 볼 수 있다", async ({
  page,
}, testInfo) => {
  await signIn(page, "USER", "new");
  await page.route("**/api/v1/restaurants/search", (route) =>
    route.fulfill({ json: { items: [], truncated: false } }),
  );
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", { name: "핀으로 국산 재료를 구분해요" }),
  ).toBeVisible();
  await expect(dialog.getByText("1 / 4")).toBeVisible();
  const narrow = (page.viewportSize()?.width ?? 0) <= 640;
  // 좁은 화면에서는 아래에 붙고, 넓은 화면에서는 가운데에 뜬다. 나타나는 움직임이 끝난 뒤에 잰다.
  if (narrow)
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return Math.round(box!.y + box!.height);
      })
      .toBe(page.viewportSize()!.height);
  else expect((await dialog.boundingBox())!.width).toBe(480);
  await noSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath("tutorial.png") });
  for (const title of [
    "조건을 골라 찾아요",
    "가게를 누르면 근거가 보여요",
    "없는 가게는 제보해 주세요",
  ]) {
    await dialog.getByRole("button", { name: "다음" }).click();
    const heading = dialog.getByRole("heading", { name: title });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
  }
  const start = dialog.getByRole("button", { name: "시작하기" });
  expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await start.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "우리 동네 김치",
  );
  await expect(page.getByText("서버에 연결됐어요.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "이용 방법 다시 보기" }).click();
  await expect(dialog.getByText("1 / 4")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
