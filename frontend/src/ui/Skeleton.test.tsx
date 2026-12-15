import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Skeleton, SkeletonWord } from "./Skeleton";

it("무엇을 불러오는지만 알리고 자리 표시 막대는 보조 기술에서 숨긴다", () => {
  const { container } = render(
    <Skeleton shape="cards" label="가게를 찾고 있어요." />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("가게를 찾고 있어요.");
  const cards = container.querySelectorAll(".skeleton-card");
  expect(cards).toHaveLength(3);
  for (const card of cards) expect(card).toHaveAttribute("aria-hidden", "true");
});

it("문장 안의 짧은 값도 설명을 글자로 남긴다", () => {
  render(
    <p>
      <SkeletonWord label="좋아요 수를 불러오고 있어요." />
    </p>,
  );
  expect(screen.getByText("좋아요 수를 불러오고 있어요.")).toBeInTheDocument();
});
