import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { authenticatedFetch } from "../auth/session";
import { PhotoUpload } from "./PhotoUpload";
vi.mock("../auth/session", () => ({ authenticatedFetch: vi.fn() }));

let uploads = 0;
// 올리기 요청에는 차례대로 다른 식별자를 돌려주고, 미리보기 요청은 실패시켜 글자만 남긴다.
function acceptUploads() {
  vi.mocked(authenticatedFetch).mockImplementation((_, options) =>
    options?.method === "POST"
      ? Promise.resolve(
          new Response(
            JSON.stringify({
              id: `test-media-${++uploads}`,
              contentType: "image/png",
            }),
            { status: 201 },
          ),
        )
      : Promise.reject(new ApiError(404)),
  );
}
const posts = () =>
  vi
    .mocked(authenticatedFetch)
    .mock.calls.filter(([, options]) => options?.method === "POST");
const png = (name = "proof.png") =>
  new File(["test-image"], name, { type: "image/png" });

function Harness({ max = 5, changed }: { max?: number; changed?: () => void }) {
  const [ids, setIds] = useState<string[]>([]);
  return (
    <PhotoUpload
      title="원산지 표시판 사진"
      help="10MB 이하의 JPEG나 PNG 사진을 올려 주세요."
      max={max}
      ids={ids}
      onChange={(next) => {
        changed?.();
        setIds(next);
      }}
    />
  );
}

beforeEach(() => {
  uploads = 0;
  vi.mocked(authenticatedFetch).mockReset();
});

describe("증빙 사진 첨부", () => {
  it("사진을 고르면 단추를 더 누르지 않아도 바로 올리고 올린 사진 칸을 보여 준다", async () => {
    acceptUploads();
    const changed = vi.fn();
    render(<Harness changed={changed} />);
    const user = userEvent.setup();
    await user.upload(screen.getByLabelText("사진 고르기"), png());
    expect(
      await screen.findByRole("button", { name: "1번째 사진 빼기" }),
    ).toBeInTheDocument();
    expect(screen.getByText("1번째 사진을 올렸어요.")).toBeInTheDocument();
    expect(authenticatedFetch).toHaveBeenCalledWith(
      "/api/v1/media",
      expect.objectContaining({ method: "POST", body: expect.any(FormData) }),
    );
    expect(changed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("지원하지 않는 형식은 전송하지 않고 무엇을 골라야 하는지 알린다", async () => {
    render(<Harness />);
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      screen.getByLabelText("사진 고르기"),
      new File(["<svg/>"], "proof.svg", { type: "image/svg+xml" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "JPEG나 PNG 사진만 올릴 수 있어요. 다른 사진을 골라 주세요.",
    );
    expect(authenticatedFetch).not.toHaveBeenCalled();
    expect(screen.queryByText("올리지 못했어요")).not.toBeInTheDocument();
  });
  it("너무 큰 사진은 형식 오류와 다른 문구로 알리고 전송하지 않는다", async () => {
    render(<Harness />);
    const large = png("large.png");
    Object.defineProperty(large, "size", { value: 10 * 1024 * 1024 + 1 });
    await userEvent.setup().upload(screen.getByLabelText("사진 고르기"), large);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "사진이 10MB보다 커요. 10MB 이하인 사진을 골라 주세요.",
    );
    expect(authenticatedFetch).not.toHaveBeenCalled();
  });
  it("실패를 올린 사진으로 표시하지 않고 사용자가 다시 고를 수 있다", async () => {
    vi.mocked(authenticatedFetch).mockRejectedValue(new Error("test-network"));
    const changed = vi.fn();
    render(<Harness changed={changed} />);
    const user = userEvent.setup();
    await user.upload(screen.getByLabelText("사진 고르기"), png("proof.jpg"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "사진을 올리지 못했어요",
    );
    expect(screen.getByText("올리지 못했어요")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "1번째 사진 빼기" }),
    ).not.toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
    expect(screen.getByLabelText("사진 고르기")).toBeEnabled();
    expect(posts()).toHaveLength(1);
    acceptUploads();
    await user.upload(screen.getByLabelText("사진 고르기"), png());
    expect(
      await screen.findByRole("button", { name: "1번째 사진 빼기" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("올릴 수 있는 장수를 채우면 고르는 칸을 없애고 먼저 빼라고 안내한다", async () => {
    acceptUploads();
    render(<Harness max={2} />);
    const user = userEvent.setup();
    expect(
      screen.getByText("사진은 2장까지 올릴 수 있어요."),
    ).toBeInTheDocument();
    await user.upload(screen.getByLabelText("사진 고르기"), png("one.png"));
    await screen.findByRole("button", { name: "1번째 사진 빼기" });
    await user.upload(screen.getByLabelText("사진 고르기"), png("two.png"));
    const last = await screen.findByRole("button", { name: "2번째 사진 빼기" });
    expect(
      screen.getByText(
        "사진 2장을 모두 올렸어요. 다른 사진을 올리려면 올린 사진을 먼저 빼 주세요.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("사진 고르기")).not.toBeInTheDocument();
    expect(last).toHaveFocus();
    await user.click(last);
    expect(screen.getByText("2번째 사진을 뺐어요.")).toBeInTheDocument();
    expect(screen.getByLabelText("사진 고르기")).toHaveFocus();
    expect(
      screen.queryByRole("button", { name: "2번째 사진 빼기" }),
    ).not.toBeInTheDocument();
  });
});
