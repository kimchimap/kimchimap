export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code?: string,
  ) {
    super("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}
