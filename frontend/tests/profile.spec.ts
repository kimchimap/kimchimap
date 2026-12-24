import { expect, test, type Page } from "@playwright/test";
import { nickname, noSidewaysScroll, pixel, signIn } from "./member";

async function session(page: Page, member: () => object) {
  await page.addInitScript(() => localStorage.setItem("km-tutorial-seen", "1"));
  await page.route("**/api/v1/auth/csrf", (route) =>
    route.fulfill({ json: { token: "test-csrf", headerName: "X-CSRF-TOKEN" } }),
  );
  await page.route("**/api/v1/auth/refresh", (route) =>
    route.fulfill({
      json: { accessToken: "test-access", tokenType: "Bearer" },
    }),
  );
  await page.route("**/api/v1/members/me", (route) =>
    route.fulfill({ json: member() }),
  );
}

test("처음 로그인한 회원은 닉네임과 프로필 사진을 정해야 가입이 끝나고 지도로 간다", async ({
  page,
}, testInfo) => {
  let profile: { nickname?: string; avatarMediaId?: string } = {};
  await session(page, () => ({
    id: "test-new-member",
    role: "USER",
    registered: Boolean(profile.nickname),
    ...profile,
  }));
  const asked: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/v1\/(restaurants|catalogs|likes|rankings)/.test(path))
      asked.push(path);
  });
  await page.route("**/api/v1/media/avatars", (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers().authorization).toBe("Bearer test-access");
    return route.fulfill({ status: 201, json: { id: "test-avatar" } });
  });
  await page.route("**/api/v1/media/test-avatar/avatar", (route) =>
    route.fulfill({ contentType: "image/png", body: pixel }),
  );
  let attempts = 0;
  await page.route("**/api/v1/members/me/profile", (route) => {
    expect(route.request().method()).toBe("PUT");
    const body = route.request().postDataJSON() as typeof profile;
    attempts++;
    if (attempts === 1)
      return route.fulfill({ status: 409, json: { code: "NICKNAME_TAKEN" } });
    profile = body;
    return route.fulfill({ json: body });
  });
  await page.route("**/api/v1/restaurants/search", (route) =>
    route.fulfill({ json: { items: [], truncated: false } }),
  );

  // 어느 주소로 와도 프로필 등록에 머물고, 가입 전에는 가게 자료를 읽지 않는다.
  await page.goto("/mypage/reports");
  await expect(page).toHaveURL("/signup");
  await expect(
    page.getByRole("heading", { level: 1, name: "프로필 등록" }),
  ).toBeVisible();
  const nav = page.getByRole("navigation", { name: "회원 메뉴" });
  await expect(nav.getByRole("button", { name: "로그아웃" })).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "메뉴" })).toHaveCount(0);
  expect(asked).toEqual([]);

  const field = page.getByLabel("닉네임");
  const submit = page.getByRole("button", { name: "가입 완료" });
  await field.fill("김");
  await submit.click();
  await expect(
    page.getByText("2~12자로 한글, 영문, 숫자, 밑줄(_)만 쓸 수 있어요."),
  ).toBeVisible();
  await expect(field).toBeFocused();
  expect(attempts).toBe(0);

  await page.getByLabel("프로필 사진 파일").setInputFiles({
    name: "face.png",
    mimeType: "image/png",
    buffer: pixel,
  });
  await expect(page.getByRole("button", { name: "사진 바꾸기" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "기본 그림 쓰기" }),
  ).toBeVisible();
  await noSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath("signup.png") });

  await field.fill("김치러버");
  await submit.click();
  await expect(
    page.getByText("이미 쓰고 있는 닉네임이에요. 다른 닉네임을 적어 주세요."),
  ).toBeVisible();
  await expect(page).toHaveURL("/signup");
  await field.fill("배추도사");
  await submit.click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "우리 동네 김치",
  );
  expect(profile).toEqual({
    nickname: "배추도사",
    avatarMediaId: "test-avatar",
  });
  expect(attempts).toBe(2);
});

test("마이페이지는 프로필 줄 아래 탭 네 개로 좋아요·내 제보·내 신고·계정 관리를 오간다", async ({
  page,
}, testInfo) => {
  await signIn(page);
  for (const path of ["likes", "reports", "information-reports"])
    await page.route(`**/api/v1/${path}?*`, (route) =>
      route.fulfill({ json: { items: [] } }),
    );
  await page.goto("/mypage");
  const main = page.getByRole("main");
  await expect(main.getByText(nickname, { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: "프로필 수정" })).toHaveAttribute(
    "href",
    "/mypage/profile",
  );
  const tabs = page.getByRole("navigation", { name: "마이페이지 메뉴" });
  await expect(tabs.getByRole("link")).toHaveText([
    "좋아요",
    "내 제보",
    "내 신고",
    "계정 관리",
  ]);
  await expect(tabs.getByRole("link", { name: "좋아요" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText(/아직 좋아요한 가게가 없어요/)).toBeVisible();
  for (const tab of await tabs.getByRole("link").all())
    expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await noSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath("mypage.png") });

  await tabs.getByRole("link", { name: "내 제보" }).click();
  await expect(page).toHaveURL("/mypage/reports");
  await expect(page.getByText("제보한 내용이 없어요")).toBeVisible();
  await tabs.getByRole("link", { name: "내 신고" }).click();
  await expect(page).toHaveURL("/mypage/information-reports");
  await expect(page.getByText("신고한 내용이 없어요")).toBeVisible();
  await tabs.getByRole("link", { name: "계정 관리" }).click();
  await expect(page).toHaveURL("/mypage/account");
  await expect(
    page.getByRole("heading", { name: "로그인 기기 관리" }),
  ).toBeVisible();
  await expect(tabs.getByRole("link", { name: "계정 관리" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("body")).not.toContainText("개발 중");

  // 프로필 수정은 지금 닉네임을 채워 두고, 저장하면 마이페이지로 돌아온다.
  let saved: unknown;
  await page.route("**/api/v1/members/me/profile", (route) => {
    saved = route.request().postDataJSON();
    return route.fulfill({ json: saved });
  });
  await main.getByRole("link", { name: "프로필 수정" }).click();
  await expect(page.getByLabel("닉네임")).toHaveValue(nickname);
  await page.getByLabel("닉네임").fill("새닉네임_1");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page).toHaveURL("/mypage");
  expect(saved).toEqual({ nickname: "새닉네임_1" });
});

test("제보 랭킹은 기간 네 가지를 오가며 순위와 내 순위를 보여 준다", async ({
  page,
}, testInfo) => {
  await signIn(page);
  const asked: string[] = [];
  await page.route("**/api/v1/rankings/reports?*", (route) => {
    const period = new URL(route.request().url()).searchParams.get("period")!;
    asked.push(period);
    return route.fulfill({
      json:
        period === "DAILY"
          ? { period, entries: [], mine: { reports: 0 } }
          : {
              period,
              entries: [
                { rank: 1, nickname: "배추도사", reports: 24, me: false },
                { rank: 2, nickname, reports: 3, me: true },
                {
                  rank: 2,
                  nickname: "kimchi_lover12",
                  reports: 3,
                  me: false,
                },
              ],
              mine: { rank: 2, reports: 3 },
            },
    });
  });
  await page.goto("/rankings");
  await expect(
    page.getByRole("heading", { level: 1, name: "제보 랭킹" }),
  ).toBeVisible();
  await expect(
    page.getByText("지금까지 승인된 제보를 모두 세요."),
  ).toBeVisible();
  const rows = page.getByRole("list").getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("배추도사");
  await expect(rows.nth(0)).toContainText("24건");
  await expect(rows.nth(1)).toHaveClass(/is-me/);
  await expect(
    page.getByRole("heading", { name: "내 순위" }).locator(".."),
  ).toContainText(`2${nickname}3건`);
  await noSidewaysScroll(page);
  await page.screenshot({ path: testInfo.outputPath("ranking.png") });

  const periods = page.getByRole("group", { name: "랭킹 기간" });
  await periods.getByRole("button", { name: "주간" }).click();
  await expect(page).toHaveURL("/rankings?period=weekly");
  await expect(
    page.getByText("이번 주 월요일부터 승인된 제보를 세요."),
  ).toBeVisible();
  await periods.getByRole("button", { name: "월간" }).click();
  await expect(
    page.getByText("이번 달 1일부터 승인된 제보를 세요."),
  ).toBeVisible();
  await periods.getByRole("button", { name: "일간" }).click();
  await expect(
    page.getByRole("heading", { name: "이 기간에 승인된 제보가 아직 없어요." }),
  ).toBeVisible();
  await expect(periods.getByRole("button", { name: "일간" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // 개발 서버는 화면을 두 번 붙여 보느라 첫 요청을 다시 보낼 수 있어 기간이 바뀐 순서만 본다.
  expect(asked.filter((period, index) => period !== asked[index - 1])).toEqual([
    "ALL",
    "WEEKLY",
    "MONTHLY",
    "DAILY",
  ]);
});
