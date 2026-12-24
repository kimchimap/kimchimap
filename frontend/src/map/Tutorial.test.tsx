import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { Tutorial } from "./Tutorial";
import { rememberTutorialSeen, tutorialSeen } from "./tutorial-storage";

beforeEach(() => localStorage.clear());

it("네 단계를 차례로 넘기고 마지막에 시작하기로 닫는다", async () => {
  const onClose = vi.fn();
  const user = userEvent.setup();
  render(<Tutorial onClose={onClose} />);
  const dialog = screen.getByRole("dialog", {
    name: "핀으로 국산 재료를 구분해요",
  });
  expect(dialog).toHaveTextContent("1 / 4");
  expect(
    screen.queryByRole("button", { name: "이전" }),
  ).not.toBeInTheDocument();
  for (const title of [
    "조건을 골라 찾아요",
    "가게를 누르면 근거가 보여요",
    "없는 가게는 제보해 주세요",
  ]) {
    await user.click(screen.getByRole("button", { name: "다음" }));
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  }
  expect(dialog).toHaveTextContent("4 / 4");
  expect(
    screen.queryByRole("button", { name: "건너뛰기" }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "이전" }));
  expect(dialog).toHaveTextContent("3 / 4");
  await user.click(screen.getByRole("button", { name: "다음" }));
  expect(onClose).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "시작하기" }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("건너뛰기와 닫기 키로도 닫는다", async () => {
  const onClose = vi.fn();
  render(<Tutorial onClose={onClose} />);
  await userEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
  fireEvent(screen.getByRole("dialog"), new Event("cancel"));
  expect(onClose).toHaveBeenCalledTimes(2);
});

it("본 것을 이 브라우저에만 적어 두고, 적지 못하면 다시 띄우지 않는다", () => {
  expect(tutorialSeen()).toBe(false);
  rememberTutorialSeen();
  expect(tutorialSeen()).toBe(true);
  expect(localStorage.getItem("km-tutorial-seen")).toBe("1");
  const blocked = vi
    .spyOn(Storage.prototype, "getItem")
    .mockImplementation(() => {
      throw new Error("blocked");
    });
  expect(tutorialSeen()).toBe(true);
  blocked.mockRestore();
});
