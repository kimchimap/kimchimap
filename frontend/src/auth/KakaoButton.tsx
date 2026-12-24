// 카카오 로그인 단추는 제공사 지침대로 말풍선 심볼을 글자 앞에 둔다.
export function KakaoButton({ children }: { children: string }) {
  return (
    <a className="login-button" href="/api/v1/auth/login/kakao">
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M10 2.5c-4.56 0-8.25 2.9-8.25 6.47 0 2.3 1.53 4.33 3.84 5.48-.17.62-.61 2.26-.7 2.61-.11.43.16.43.33.31.14-.09 2.17-1.47 3.05-2.07.56.08 1.14.13 1.73.13 4.56 0 8.25-2.9 8.25-6.46S14.56 2.5 10 2.5Z" />
      </svg>
      {children}
    </a>
  );
}
