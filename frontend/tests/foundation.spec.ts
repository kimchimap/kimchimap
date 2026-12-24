import { expect, test } from "@playwright/test";
import { noSidewaysScroll, signIn } from "./member";

test("로그인하지 않으면 첫 화면에 소개를 보여 주고 가게 정보를 요청하지 않는다", async ({
  page,
}, testInfo) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/v1\/(restaurants|catalogs|likes)/.test(path)) asked.push(path);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "국산 김치를 쓰는 식당을",
  );
  for (const start of await page
    .getByRole("link", { name: "카카오로 시작하기" })
    .all())
    await expect(start).toHaveAttribute("href", "/api/v1/auth/login/kakao");
  await expect(
    page.getByRole("link", { name: "카카오로 시작하기" }),
  ).toHaveCount(2);
  await expect(
    page.getByText("이용자들이 직접 제보하고 함께 나누는 지도예요."),
  ).toBeVisible();
  // 쓸데없는 이름표와 면책 문구를 두지 않는다.
  await expect(page.locator("body")).not.toContainText(
    /예시|개발 중|수입산|위생|식별 정보/,
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // 카카오 단추에는 글자 앞에 심볼이 있다.
  await expect(
    page
      .getByRole("link", { name: "카카오로 시작하기" })
      .first()
      .locator("svg"),
  ).toBeVisible();
  // 처음 열 때의 등장이 끝난 뒤, 지도 그림의 핀이 가게 카드에 가려지지 않는다.
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().map((animation) => animation.finished),
    ),
  );
  const card = (await page.locator(".intro-map .sample-shop").boundingBox())!;
  for (const pin of await page.locator(".intro-map > img").all()) {
    const box = (await pin.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(card.y);
  }
  const nav = page.getByRole("navigation", { name: "회원 메뉴" });
  await expect(nav.getByRole("link", { name: "로그인" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "마이페이지" })).toHaveCount(0);
  await noSidewaysScroll(page);
  // 아래 구역은 화면에 들어올 때 한 번 나타난다.
  const closing = page.locator(".intro-closing");
  await closing.scrollIntoViewIfNeeded();
  await expect(closing).toHaveClass(/is-shown/);
  await expect(closing).toHaveCSS("opacity", "1");
  await page.screenshot({
    path: testInfo.outputPath("intro.png"),
    fullPage: true,
  });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "본문으로 이동" })).toBeFocused();
  await page.getByRole("link", { name: "정보 확인 기준" }).click();
  await expect(page).toHaveURL("/about/data");
  expect(asked).toEqual([]);
});

test("로그인하면 첫 화면이 실제 서버에 연결된 지도이고 가상 업소를 노출하지 않는다", async ({
  page,
}, testInfo) => {
  await signIn(page);
  await page.route("**/api/v1/restaurants/search", (route) =>
    route.fulfill({ json: { items: [], truncated: false } }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "우리 동네 김치",
  );
  await expect(
    page.getByText("서버에 연결됐어요.", { exact: true }),
  ).toContainText("서버에 연결됐어요.");
  await expect(page.locator("body")).not.toContainText(/수입산|개발 중/);
  await expect(
    page.getByRole("button", { name: "현재 위치 보기" }),
  ).toBeVisible();
  await noSidewaysScroll(page);
  await page.screenshot({
    path: testInfo.outputPath("home.png"),
    fullPage: true,
  });
});

test("로그인하지 않고 가게 주소로 오면 가게 정보를 읽지 않고 로그인을 안내한다", async ({
  page,
}) => {
  const id = "00000000-0000-4000-8000-00000000abcd";
  const asked: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/v1/restaurants")) asked.push(path);
  });
  await page.goto(`/restaurants/${id}`);
  await expect(
    page.getByRole("heading", { name: "로그인한 뒤 가게 정보를 볼 수 있어요" }),
  ).toBeVisible();
  expect(asked).toEqual([]);
  await page
    .getByRole("main")
    .getByRole("link", { name: "로그인", exact: true })
    .click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByText(/지도에서 찾고, 좋아요를/)).toBeVisible();
});

test("실제 서버는 로그인하지 않은 가게·검색·목록 요청을 거절한다", async ({
  page,
}) => {
  const id = "00000000-0000-4000-8000-00000000abcd";
  for (const path of [
    `/api/v1/restaurants/${id}`,
    `/api/v1/restaurants/${id}/likes`,
    "/api/v1/catalogs/ingredients",
    "/api/v1/catalogs/countries",
  ])
    expect((await page.request.get(path)).status(), path).toBe(401);
  for (const path of [
    "/api/v1/restaurants/search",
    "/api/v1/restaurants/places",
  ])
    expect((await page.request.post(path, { data: {} })).status(), path).toBe(
      403,
    );
  expect((await page.request.get("/api/v1/system/status")).status()).toBe(200);
});
