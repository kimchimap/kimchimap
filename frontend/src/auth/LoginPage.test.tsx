import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthCompletePage } from "./LoginPage";
import { rememberReturnPath } from "./returnPath";
import { sessionSnapshot } from "./session";
vi.mock("./session", () => ({
  sessionSnapshot: vi.fn(),
  subscribeSession: () => () => {},
  restoreSession: vi.fn(),
}));
function Where() {
  const location = useLocation();
  return <p>{location.pathname + location.search}</p>;
}
function show() {
  render(
    <MemoryRouter initialEntries={["/auth/complete"]}>
      <Routes>
        <Route path="/auth/complete" element={<AuthCompletePage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(sessionSnapshot).mockReturnValue({
    status: "authenticated",
    member: { id: "test-member", role: "USER" },
  });
});

it("로그인을 마치면 로그인을 누른 화면으로 돌아간다", async () => {
  rememberReturnPath("/reports/new?placeId=12345&name=test");
  show();
  expect(
    await screen.findByText("/reports/new?placeId=12345&name=test"),
  ).toBeInTheDocument();
});

it("기억한 화면이 없으면 지도로 간다", async () => {
  show();
  expect(await screen.findByText("/")).toBeInTheDocument();
});
