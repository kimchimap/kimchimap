// 튜토리얼을 봤는지만 이 브라우저에 적어 둔다. 회원 정보는 담지 않는다.
const key = "km-tutorial-seen";

export function tutorialSeen(): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    // 저장소를 쓸 수 없으면 올 때마다 뜨지 않게 본 것으로 친다. 목록 아래에서 다시 열 수 있다.
    return true;
  }
}

export function rememberTutorialSeen() {
  try {
    localStorage.setItem(key, "1");
  } catch {
    // 적어 두지 못해도 이번 화면에서는 닫힌다.
  }
}
