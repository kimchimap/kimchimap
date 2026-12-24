import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";
import { getRestaurant } from "../api/client";
import { RestaurantDetail } from "./RestaurantDetail";

const visitor = { status: "anonymous" };
vi.mock("../auth/session", () => ({
  sessionSnapshot: () => visitor,
  subscribeSession: () => () => {},
}));
vi.mock("../like/LikeToggle", () => ({ LikeToggle: () => null }));
vi.mock("../api/client", async (original) => ({
  ...(await original<typeof import("../api/client")>()),
  getRestaurant: vi.fn(),
}));

function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RestaurantDetail id="shop" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it("국내산으로 확인된 재료가 있는 품목만 보여 주고 상태 문구를 붙이지 않는다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "shop",
    name: "예시 김치찌개",
    address: "서울 중구 예시로 12",
    businessStatus: "OPEN",
    scopes: [
      {
        id: "side",
        name: "배추김치",
        usage: "SIDE_DISH",
        origins: [
          {
            ingredientId: "cabbage",
            ingredientName: "배추",
            selectedRecordId: "claim",
            claims: [
              {
                id: "claim",
                classification: "DOMESTIC",
                originalExpression: "배추김치(배추: 국내산)",
                freshness: "RECENT",
              },
            ],
          },
        ],
      },
      { id: "stew", name: "찌개 김치", usage: "STEW", origins: [] },
    ],
    designations: [],
  });
  const { container } = show();
  expect(
    await screen.findByRole("heading", { name: "배추", level: 4 }),
  ).toBeInTheDocument();
  const cells = container.querySelectorAll(".origin-board.large .board-cell");
  expect(cells).toHaveLength(1);
  expect(cells[0]).toHaveTextContent("배추 국내산");
  expect(cells[0]).toHaveClass("is-domestic");
  expect(screen.getByText("현재 대표 근거")).toBeInTheDocument();
  expect(screen.queryByText(/찌개 김치/)).not.toBeInTheDocument();
  expect(
    screen.queryByText(/확인이 필요|검토 필요|유효한 정보 없음|만료/),
  ).not.toBeInTheDocument();
});

it("국내산으로 확인된 재료가 하나도 없으면 정보가 없다고 알린다", async () => {
  vi.mocked(getRestaurant).mockResolvedValue({
    id: "shop",
    name: "예시 김치찌개",
    scopes: [{ id: "stew", name: "찌개 김치", usage: "STEW", origins: [] }],
    designations: [],
  });
  const { container } = show();
  expect(
    await screen.findByText(
      "아직 원산지 정보가 없어요. 그렇다고 수입산이라는 뜻은 아니에요.",
    ),
  ).toBeInTheDocument();
  expect(container.querySelector(".origin-board")).toBeNull();
});
