import { ApiError } from "../api/client";

export type SubmitFailure = { message: string; conflict: boolean };

// 409와 400·404는 화면마다 문구가 다르다. 나머지는 같은 틀을 쓴다.
// codes는 상태 코드만으로 까닭을 알 수 없는 실패의 문구다. 다시 읽어도 풀리지 않으면 conflict를 끈다.
export function submitFailure(
  cause: unknown,
  copy: {
    conflict: string;
    codes?: Record<string, SubmitFailure>;
    invalid: string;
    missing?: string;
    unavailable?: string;
    check: string;
  },
): SubmitFailure {
  const status = cause instanceof ApiError ? cause.status : 0;
  const known =
    cause instanceof ApiError && cause.code
      ? copy.codes?.[cause.code]
      : undefined;
  if (known) return known;
  if (status === 409) return { message: copy.conflict, conflict: true };
  const message =
    status === 404 && copy.missing
      ? copy.missing
      : status === 400 || status === 404
        ? copy.invalid
        : status === 401
          ? "로그인이 만료됐어요. 다시 로그인해 주세요."
          : status === 403
            ? "이 작업을 할 권한이 없어요."
            : status === 429
              ? "요청이 몰리고 있어요. 잠시 후 다시 시도해 주세요."
              : status === 503 && copy.unavailable
                ? copy.unavailable
                : `제대로 처리됐는지 확인하지 못했어요. 적은 내용은 그대로 있어요. ${copy.check} 확인한 뒤 다시 시도해 주세요.`;
  return { message, conflict: false };
}

// 오류가 난 첫 칸으로 초점을 옮긴다. 고르기 단추는 묶음 이름으로 찾는다.
export function focusField(id: string | undefined) {
  if (!id) return;
  (
    document.getElementById(id) ??
    document.querySelector<HTMLElement>(`input[name="${id}"]`)
  )?.focus();
}
