// 카카오 로그인은 화면을 벗어났다 돌아오므로, 로그인을 누른 화면을 잠깐 기억해 둔다.
const key = "km-login-return";
const lifetime = 10 * 60 * 1000;

export function rememberReturnPath(path: string) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ path, at: Date.now() }));
  } catch {
    // 저장소를 쓸 수 없으면 로그인 뒤 첫 화면으로 간다.
  }
}

export function takeReturnPath(): string | undefined {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return undefined;
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null) return undefined;
    const { path, at } = saved as { path?: unknown; at?: unknown };
    if (
      typeof path !== "string" ||
      typeof at !== "number" ||
      Date.now() - at > lifetime ||
      !/^\/(?![/\\])/.test(path) ||
      /^\/(login|auth)(\/|\?|$)/.test(path)
    )
      return undefined;
    return path;
  } catch {
    return undefined;
  }
}
