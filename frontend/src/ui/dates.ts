const zone = { timeZone: "Asia/Seoul" } as const;

export function formatDay(value: string | undefined): string {
  return value ? new Date(value).toLocaleDateString("ko-KR", zone) : "";
}

export function formatDayTime(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString("ko-KR", {
        ...zone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
}

// 목록 표처럼 좁은 곳에서는 해를 빼고 적는다.
export function formatShortDayTime(value: string | undefined): string {
  return value
    ? new Date(value).toLocaleString("ko-KR", {
        ...zone,
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
}

export function formatClock(value: Date): string {
  return value.toLocaleTimeString("ko-KR", zone);
}

// 날짜만 있는 값(2026-12-12)은 시간대 계산 없이 같은 모양으로 적는다.
export function formatPlainDay(value: string | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  return match
    ? `${Number(match[1])}. ${Number(match[2])}. ${Number(match[3])}.`
    : (value ?? "");
}
