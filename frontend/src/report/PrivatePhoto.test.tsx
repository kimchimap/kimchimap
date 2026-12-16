import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";
import { PrivatePhoto } from "./PrivatePhoto";
vi.mock("../auth/session", () => ({ authenticatedFetch: vi.fn() }));
beforeEach(() => {
  vi.mocked(authenticatedFetch).mockReset();
});

describe("비공개 증빙 사진", () => {
  it("보관 기간이 지나 삭제된 사진은 다시 열어 보라는 오류로 안내하지 않는다", async () => {
    vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(410));
    render(<PrivatePhoto id="test-expired-media" index={0} />);
    expect(
      await screen.findByText("사진 1은 보관 기간이 지나 삭제되었어요."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("그 밖의 실패는 불러오기 오류로 알린다", async () => {
    vi.mocked(authenticatedFetch).mockRejectedValue(new ApiError(503));
    render(<PrivatePhoto id="test-failed-media" index={1} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "사진 2을 불러오지 못했어요",
    );
  });
});
