import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { vi } from "vitest";
import { Where } from "./router";

// 관리자 화면을 실제 경로 모양 그대로 그린다. 다른 경로로 가면 주소만 보여 준다.
export function renderAdmin(
  element: ReactNode,
  route: string | string[],
  at: string,
) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          {[route].flat().map((path) => (
            <Route key={path} path={path} element={element} />
          ))}
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// jsdom에는 화면 너비 질의가 없어 좁은 화면으로 그려진다. 넓은 화면을 볼 때만 흉내 낸다.
export function wideScreen(wide = true) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("min-width") ? wide : !wide,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

export const admin = {
  status: "authenticated" as const,
  member: { id: "test-admin", role: "ADMIN" as const },
};
export const user = {
  status: "authenticated" as const,
  member: { id: "test-user", role: "USER" as const },
};
