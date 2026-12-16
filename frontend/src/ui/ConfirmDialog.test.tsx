import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

function Harness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        제보 철회
      </button>
      <ConfirmDialog
        open={open}
        title="제보를 철회할까요?"
        description="철회하면 이 제보는 더 검토하지 않아요. 되돌릴 수 없어요."
        confirmLabel="철회하기"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
      />
    </>
  );
}

it("닫혀 있으면 아무것도 그리지 않고, 열면 제목과 설명이 이어진 모달 팝업이 된다", async () => {
  render(<Harness onConfirm={vi.fn()} />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "제보 철회" }));
  const dialog = screen.getByRole("dialog", { name: "제보를 철회할까요?" });
  expect(dialog).toHaveAttribute("open");
  expect(dialog).toHaveAccessibleDescription(
    "철회하면 이 제보는 더 검토하지 않아요. 되돌릴 수 없어요.",
  );
});
it("확인 단추를 눌러야만 실행한다", async () => {
  const confirmed = vi.fn();
  render(<Harness onConfirm={confirmed} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "제보 철회" }));
  expect(confirmed).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "철회하기" }));
  expect(confirmed).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
it("그만두기, Esc, 바깥 누르기는 실행하지 않고 닫으며 연 단추로 초점을 돌려준다", async () => {
  const confirmed = vi.fn();
  render(<Harness onConfirm={confirmed} />);
  const user = userEvent.setup();
  const opener = screen.getByRole("button", { name: "제보 철회" });

  await user.click(opener);
  await user.click(screen.getByRole("button", { name: "그만두기" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();

  await user.click(opener);
  // 브라우저는 Esc를 누르면 dialog에 cancel 이벤트를 보낸다.
  fireEvent(
    screen.getByRole("dialog"),
    new Event("cancel", { cancelable: true }),
  );
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();

  await user.click(opener);
  await user.click(screen.getByRole("dialog"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(confirmed).not.toHaveBeenCalled();
});
it("팝업 안쪽을 눌러서는 닫히지 않는다", async () => {
  render(<Harness onConfirm={vi.fn()} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "제보 철회" }));
  await user.click(screen.getByText("제보를 철회할까요?"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});
