import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StatusBadge } from "./StatusBadge";
import { informationReportStatusCodes, reportStatusCodes } from "./status";

it("제보와 신고의 대기 상태를 같은 이름으로 부르고 상태마다 글자와 기호를 함께 보여 준다", () => {
  const labels = [...reportStatusCodes, ...informationReportStatusCodes].map(
    (code) => {
      const { container, unmount } = render(<StatusBadge code={code} />);
      const label = container.textContent;
      expect(container.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      unmount();
      return label;
    },
  );
  expect(labels).toEqual([
    "검토 대기",
    "보완 요청",
    "승인",
    "반려",
    "철회",
    "검토 대기",
    "처리 완료",
    "기각",
  ]);
});
it("모르는 상태를 승인이나 완료처럼 보이게 하지 않는다", () => {
  const { container } = render(<StatusBadge code="SOMETHING_NEW" />);
  expect(screen.getByText("상태 확인 필요")).toHaveClass("is-warn");
  expect(container.querySelector(".is-leaf")).not.toBeInTheDocument();
});
