import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";
import { PrivatePhoto } from "./PrivatePhoto";
vi.mock("../auth/session", () => ({ authenticatedFetch: vi.fn() }));
beforeEach(() => {
  vi.mocked(authenticatedFetch).mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("비공개 증빙 사진", () => {
  it("보관 기간이 지나 삭제된 사진은 다시 열어 보라는 오류로 안내하지 않는다", async () => {
    vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(410));
    render(<PrivatePhoto id="test-expired-media" index={0} />);
    expect(
      await screen.findByText("사진 1은 보관 기간이 지나 삭제되었어요."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "다시 시도" }),
    ).not.toBeInTheDocument();
  });
  it("그 밖의 실패는 몇 번째 사진인지 알리고 다시 시도하면 사진을 보여 준다", async () => {
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:test-photo",
      revokeObjectURL: () => {},
    });
    vi.mocked(authenticatedFetch)
      .mockRejectedValueOnce(new ApiError(503))
      .mockResolvedValue(new Response("test-image"));
    render(<PrivatePhoto id="test-failed-media" index={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "2번째 사진을 불러오지 못했어요.",
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "다시 시도" }));
    expect(
      await screen.findByRole("img", { name: "제출한 원산지 표시판 2" }),
    ).toHaveAttribute("src", "blob:test-photo");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(authenticatedFetch).toHaveBeenCalledTimes(2);
  });
});
