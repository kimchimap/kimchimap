import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Toast } from "./Toast";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("상태 알림으로 읽히고 시간이 지나면 스스로 닫힌다", () => {
  const closed = vi.fn();
  render(<Toast message="제보를 고쳤어요." onClose={closed} duration={4000} />);
  expect(screen.getByRole("status")).toHaveTextContent("제보를 고쳤어요.");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(3999));
  expect(closed).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(closed).toHaveBeenCalledTimes(1);
});
it("단추가 있으면 누른 일을 알리고, 가리키거나 초점이 있는 동안에는 닫히지 않는다", () => {
  const closed = vi.fn();
  const undone = vi.fn();
  render(
    <Toast
      message="좋아요를 해제했어요."
      actionLabel="되돌리기"
      onAction={undone}
      onClose={closed}
      duration={4000}
    />,
  );
  const toast = screen.getByRole("status");
  fireEvent.mouseEnter(toast);
  act(() => vi.advanceTimersByTime(10_000));
  expect(closed).not.toHaveBeenCalled();
  fireEvent.mouseLeave(toast);
  fireEvent.focus(screen.getByRole("button", { name: "되돌리기" }));
  act(() => vi.advanceTimersByTime(10_000));
  expect(closed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  expect(undone).toHaveBeenCalledTimes(1);
  fireEvent.blur(screen.getByRole("button", { name: "되돌리기" }));
  act(() => vi.advanceTimersByTime(4000));
  expect(closed).toHaveBeenCalledTimes(1);
});
