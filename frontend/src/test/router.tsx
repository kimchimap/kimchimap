import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";

// 이동 차단을 쓰는 화면은 데이터 라우터 안에서만 그릴 수 있다.
export function TestRouter({
  children,
  initialEntries = ["/"],
}: {
  children: ReactNode;
  initialEntries?: string[];
}) {
  const router = createMemoryRouter([{ path: "*", element: children }], {
    initialEntries,
  });
  return <RouterProvider router={router} />;
}
