import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SelectField, TextAreaField, TextField } from "./Field";

it("오류가 없으면 도움말만 칸에 이어 준다", () => {
  render(
    <TextField
      id="test-name"
      label="가게 이름"
      help="간판에 적힌 이름을 적어 주세요."
      defaultValue=""
    />,
  );
  const input = screen.getByLabelText("가게 이름");
  expect(input).not.toHaveAttribute("aria-invalid");
  expect(input).toHaveAccessibleDescription("간판에 적힌 이름을 적어 주세요.");
});
it("오류가 있으면 칸을 잘못된 값으로 표시하고 오류 글을 칸에 이어 준다", () => {
  render(
    <>
      <TextField
        id="test-name"
        label="가게 이름"
        error="가게 이름을 적어 주세요."
        defaultValue=""
      />
      <TextAreaField
        id="test-reason"
        label="철회 사유"
        help="2,000자까지 적을 수 있어요."
        error="철회하는 까닭을 적어 주세요."
        defaultValue=""
      />
      <SelectField
        id="test-ingredient"
        label="식재료"
        error="식재료를 골라 주세요."
        defaultValue=""
      >
        <option value="">선택해 주세요</option>
      </SelectField>
    </>,
  );
  expect(screen.getByLabelText("가게 이름")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(screen.getByLabelText("가게 이름")).toHaveAccessibleDescription(
    "가게 이름을 적어 주세요.",
  );
  expect(screen.getByLabelText("철회 사유")).toHaveAccessibleDescription(
    "2,000자까지 적을 수 있어요. 철회하는 까닭을 적어 주세요.",
  );
  expect(screen.getByLabelText("식재료")).toBeInvalid();
});
