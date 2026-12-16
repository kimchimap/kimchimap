import type { ReactNode } from "react";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";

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

// 화면이 다른 경로로 보냈는지 확인할 때 주소만 보여 주는 자리.
export function Where() {
  const location = useLocation();
  return <p aria-label="현재 주소">{location.pathname}</p>;
}
