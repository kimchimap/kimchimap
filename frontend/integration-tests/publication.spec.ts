import { expect, test, type Page } from "@playwright/test";
import type { Report } from "../src/report/api";
import { openMemberMenu } from "../tests/member";
import { oneTimeCode } from "./one-time-code";

// 닉네임은 겹칠 수 없어 실행마다 새로 만든다.
const nickname = `김치${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;

async function login(page: Page, first = false) {
  await page.goto("/login");
  await page.getByRole("link", { name: "카카오로 로그인" }).click();
  await page.getByRole("link", { name: "테스트 회원", exact: true }).click();
  if (first) {
    // 처음 로그인하면 닉네임을 정해야 가입이 끝난다. 그 전에는 다른 화면으로 갈 수 없다.
    await expect(
      page.getByRole("heading", { name: "프로필 등록", exact: true }),
    ).toBeVisible();
    await page.goto("/mypage");
    await expect(page).toHaveURL(/\/signup$/);
    await page.getByLabel("닉네임").fill(nickname);
    await page.getByRole("button", { name: "가입 완료", exact: true }).click();
    // 가입을 마치고 지도를 처음 열면 튜토리얼이 뜬다. 끝까지 넘겨야 지도를 쓸 수 있다.
    const tutorial = page.getByRole("dialog");
    await expect(tutorial.getByText("1 / 4")).toBeVisible();
    for (let step = 0; step < 3; step++)
      await tutorial.getByRole("button", { name: "다음" }).click();
    await tutorial.getByRole("button", { name: "시작하기" }).click();
    await expect(tutorial).toHaveCount(0);
  }
  const nav = await openMemberMenu(page);
  await expect(nav.getByRole("link", { name: "마이페이지" })).toBeVisible();
}

// 계정은 통합 브라우저 테스트 서버가 시작할 때 서버 명령과 같은 코드로 만든다.
async function submitAdminPassword(page: Page) {
  await page.getByLabel("아이디").fill("browser-admin");
  await page.getByLabel("비밀번호").fill("browser-test-password");
  await page.getByRole("button", { name: "계속", exact: true }).click();
}

async function linkAdminOtp(page: Page): Promise<string> {
  await submitAdminPassword(page);
  await expect(
    page.getByRole("img", { name: "Google OTP 연결 QR 코드" }),
  ).toBeVisible();
  const secret = (await page.locator(".otp-key").innerText()).replace(
    /\s/g,
    "",
  );
  await page.getByLabel("인증번호").fill(oneTimeCode(secret));
  await page.getByRole("button", { name: "연결하고 로그인" }).click();
  return secret;
}

async function logout(page: Page) {
  const nav = await openMemberMenu(page);
  await nav.getByRole("button", { name: "로그아웃", exact: true }).click();
  await expect(
    nav.getByRole("link", { name: "로그인", exact: true }),
  ).toBeVisible();
}

test("실제 서버에서 사진 제보 승인 후 지도 필터·좋아요·오류 신고를 연결한다", async ({
  page,
}) => {
  // 로그인하기 전의 첫 화면은 지도가 아니라 소개다.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "국산 김치를 쓰는 식당을",
  );
  await login(page, true);
  const name = `테스트 가상 김치 가게 ${crypto.randomUUID().slice(0, 8)}`;
  // 새 가게는 지도에서 검색해 고른 가게로만 제보한다. 실제 카카오 검색 대신 고른 결과가 담긴 주소로 들어간다.
  const place = new URLSearchParams({
    placeId: `${Date.now()}${Math.floor(Math.random() * 1000)}`,
    name,
    address: "테스트 서울 가상 주소",
    latitude: "37.5665",
    longitude: "126.978",
  });
  await page.goto(`/reports/new?${place}`);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByLabel("가게 이름")).toHaveCount(0);
  await page.getByLabel("메뉴 또는 제공 품목 이름").fill("테스트 반찬 김치");
  await page
    .getByLabel("표시판을 실제 확인한 날짜")
    .fill(new Date().toISOString().slice(0, 10));
  await page
    .getByLabel("식재료", { exact: true })
    .selectOption("00000000-0000-4000-8000-000000000001");
  await page.getByLabel("원산지 구분").selectOption("DOMESTIC");
  await page.getByLabel("표시판 원문").fill("테스트 배추 국내산");
  await page.getByRole("button", { name: "식재료 추가", exact: true }).click();
  await page
    .getByLabel("식재료", { exact: true })
    .nth(1)
    .selectOption("00000000-0000-4000-8000-000000000002");
  await page.getByLabel("원산지 구분").nth(1).selectOption("DOMESTIC");
  await page.getByLabel("표시판 원문").nth(1).fill("테스트 고춧가루 국내산");
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 100;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, 400, 100);
    context.fillStyle = "black";
    context.font = "24px sans-serif";
    context.fillText("TEST / 합성 원산지 자료", 10, 50);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  await page.getByLabel("사진 고르기").setInputFiles({
    name: "test-proof.png",
    mimeType: "image/png",
    buffer: Buffer.from(image, "base64"),
  });
  await expect(page.getByRole("img", { name: "1번째 사진" })).toBeVisible();
  await page.getByRole("checkbox", { name: /공개하는 데 동의/ }).check();
  const submitted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/reports") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "제보 제출", exact: true }).click();
  const submission = await submitted;
  expect(submission.status()).toBe(201);
  const report = (await submission.json()) as Report;
  const mediaId = report.submission?.mediaIds[0];
  expect(mediaId).toBeTruthy();
  expect(
    (await page.request.get(`/api/v1/media/${mediaId}/public`)).status(),
  ).toBe(404);
  await expect(page).toHaveURL(new RegExp(`/reports/${report.id}$`));
  await page.goto(`/admin/reports/${report.id}`);
  await expect(page.getByRole("alert")).toContainText("관리자만");
  await logout(page);
  // 관리자 화면 주소로 바로 오면 관리자 로그인을 거쳐 그 화면으로 돌아온다.
  await page.goto(`/admin/reports/${report.id}`);
  await page
    .getByRole("main")
    .getByRole("link", { name: "관리자 로그인" })
    .click();
  const otpSecret = await linkAdminOtp(page);
  await expect(page).toHaveURL(new RegExp(`/admin/reports/${report.id}$`));
  await page.getByLabel("승인", { exact: true }).check();
  await page.getByRole("checkbox", { name: /이 김치 품목과 용도/ }).check();
  await page.getByRole("checkbox", { name: /위치, 주소, 김치 표시판/ }).check();
  await page
    .getByRole("checkbox", { name: /사진 1에 개인정보가 없고/ })
    .check();
  await page.getByLabel("검수 사유").fill("테스트 합성 표시판과 위치 확인");
  await page.getByRole("button", { name: "검수 결과 반영" }).click();
  await page
    .getByRole("dialog", { name: "이 제보를 승인할까요?" })
    .getByRole("button", { name: "승인하기" })
    .click();
  const published = page.getByRole("link", { name: "공개된 가게 상세 보기" });
  await expect(published).toBeVisible();
  const detail = await published.getAttribute("href");
  expect(detail).toMatch(/^\/restaurants\/[0-9a-f-]+$/);
  await page.goto("/admin/restaurants");
  await page.getByLabel("가게 이름").fill(name);
  await page.getByRole("button", { name: "찾기", exact: true }).click();
  await expect(
    page.getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();
  // 관리자 계정으로 기존 서비스도 쓴다.
  await page.goto(detail!);
  await page.getByRole("button", { name: "좋아요 추가" }).click();
  await expect(page.getByText("좋아요 1개", { exact: true })).toBeVisible();
  await page.goto("/mypage");
  await expect(
    page.getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();
  // 넓은 화면의 관리자 화면에는 회원 메뉴가 없어 공개 화면에서 로그아웃한다.
  await page.goto("/");
  await logout(page);
  // 두 번째 로그인부터는 QR 없이 새 인증번호만 묻는다. 한 번 쓴 번호는 받지 않으므로 다음 번호를 쓴다.
  await page.goto("/admin/login");
  await submitAdminPassword(page);
  await expect(
    page.getByRole("heading", { name: "인증번호 확인" }),
  ).toBeVisible();
  await page.getByLabel("인증번호").fill(oneTimeCode(otpSecret, 1));
  await page
    .getByRole("main")
    .getByRole("button", { name: "로그인", exact: true })
    .click();
  await expect(page).toHaveURL("/admin");
  await page.goto("/");
  await logout(page);
  // 공개된 가게라도 로그인하지 않으면 서버가 내주지 않는다.
  expect((await page.request.get(`/api/v1${detail}`)).status()).toBe(401);
  await page.goto(detail!);
  await expect(
    page.getByRole("heading", { name: "로그인한 뒤 가게 정보를 볼 수 있어요" }),
  ).toBeVisible();
  await login(page);
  await page.goto("/");
  for (const filter of ["국산 배추", "국산 고춧가루", "둘 다 국산"]) {
    await page.getByRole("button", { name: filter, exact: true }).click();
    await expect(
      page.getByRole("button", { name: new RegExp(name) }),
    ).toBeVisible();
  }
  expect(
    (await page.request.get(`/api/v1/media/${mediaId}/public`)).status(),
  ).toBe(200);
  await page.goto(detail!);
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(
    page.getByText("인증 날짜 (국산김치맵 제보 승인)", { exact: true }).first(),
  ).toBeVisible();
  // 승인된 제보의 근거에는 제보자의 닉네임이 나오고, 그 제보가 랭킹에 잡힌다.
  await expect(page.getByText(nickname, { exact: true }).first()).toBeVisible();
  await page.goto("/rankings");
  const mine = page
    .locator(".ranking-list")
    .getByRole("listitem")
    .filter({ hasText: nickname });
  await expect(mine).toContainText("순위 1");
  await expect(mine).toContainText("1건");
  await page.goto(detail!);
  await page.getByRole("button", { name: "좋아요 추가" }).click();
  await expect(page.getByText("좋아요 2개", { exact: true })).toBeVisible();
  await page.goto("/mypage");
  await expect(
    page.getByRole("link", { name: new RegExp(name) }),
  ).toBeVisible();
  await page.goto(detail!);
  await page.getByRole("link", { name: "정보 오류 신고하기" }).click();
  await page
    .getByLabel("어떤 정보가 다른가요?")
    .fill("테스트 업소 전화번호 확인 요청");
  await page.getByRole("radio", { name: "전화번호가 달라요" }).check();
  await page.getByRole("button", { name: "신고 접수", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "신고 상세", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("테스트 업소 전화번호 확인 요청", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});
