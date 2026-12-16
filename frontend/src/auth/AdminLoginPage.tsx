import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { Link, Navigate, useLocation } from "react-router";
import { isAdminPath } from "../admin/navigation";
import { ApiError } from "../api/client";
import { TextField } from "../ui/Field";
import { Notice } from "../ui/Notice";
import { Toast } from "../ui/Toast";
import {
  submitCode,
  submitPassword,
  type PasswordAccepted,
} from "./adminLogin";
import { otpQr } from "./otpQr";
import { sessionSnapshot, subscribeSession } from "./session";

const LIMITED = "로그인 시도가 많아요. 15분 뒤에 다시 시도해 주세요.";
const UNCONFIRMED = "로그인을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
const EXPIRED = "시간이 지나 처음부터 다시 로그인해야 해요.";

export function AdminLoginPage() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const from: unknown = useLocation().state;
  const [accepted, setAccepted] = useState<PasswordAccepted | null>(null);
  const [notice, setNotice] = useState("");
  function restart(message = "") {
    setNotice(message);
    setAccepted(null);
  }
  if (session.member?.role === "ADMIN")
    return (
      <Navigate
        replace
        to={typeof from === "string" && isAdminPath(from) ? from : "/admin"}
      />
    );
  if (!accepted)
    return (
      <PasswordStep
        notice={notice}
        onAccepted={(next) => {
          setNotice("");
          setAccepted(next);
        }}
      />
    );
  return <CodeStep accepted={accepted} onRestart={restart} />;
}

function PasswordStep({
  notice,
  onAccepted,
}: {
  notice: string;
  onAccepted: (accepted: PasswordAccepted) => void;
}) {
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);
  const [failure, setFailure] = useState(notice);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setChecked(true);
    setFailure("");
    if (!loginId.trim() || !password) {
      focusField(form.current, loginId.trim() ? "password" : "login-id");
      return;
    }
    setBusy(true);
    try {
      onAccepted(await submitPassword(loginId.trim(), password));
    } catch (cause) {
      setFailure(passwordFailure(cause));
      setBusy(false);
    }
  }
  return (
    <main id="main-content">
      <h1>관리자 로그인</h1>
      <form
        ref={form}
        className="report-form admin-login"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        {failure && (
          <Notice tone="error" role="alert">
            {failure}
          </Notice>
        )}
        <TextField
          id="login-id"
          label="아이디"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={40}
          value={loginId}
          onChange={(event) => setLoginId(event.target.value)}
          error={
            checked && !loginId.trim() ? "아이디를 입력해 주세요." : undefined
          }
        />
        <TextField
          id="password"
          label="비밀번호"
          type="password"
          autoComplete="current-password"
          maxLength={72}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={checked && !password ? "비밀번호를 입력해 주세요." : undefined}
        />
        <button type="submit" disabled={busy}>
          {busy ? "확인 중…" : "계속"}
        </button>
      </form>
      <Link to="/login">회원 로그인으로 가기</Link>
    </main>
  );
}

function CodeStep({
  accepted,
  onRestart,
}: {
  accepted: PasswordAccepted;
  onRestart: (message?: string) => void;
}) {
  const { challenge, otpSecret, otpUri } = accepted;
  const linking = otpSecret !== undefined && otpUri !== undefined;
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  // 같은 주소에서 내용이 바뀌므로 화면 낭독기와 키보드가 새 제목부터 시작하게 한다.
  useEffect(() => heading.current?.focus(), []);
  function reject(message: string) {
    setError(message);
    focusField(form.current, "otp-code");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailure("");
    const digits = code.replace(/\s/g, "");
    if (!/^[0-9]{6}$/.test(digits)) {
      reject("앱에 나온 인증번호 6자리를 입력해 주세요.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await submitCode(challenge, digits);
    } catch (cause) {
      const reason = cause instanceof ApiError ? cause.code : undefined;
      if (reason === "ADMIN_LOGIN_EXPIRED") {
        onRestart(EXPIRED);
        return;
      }
      if (reason === "ADMIN_CODE_INVALID")
        reject("인증번호가 맞지 않아요. 앱에 나온 새 번호를 입력해 주세요.");
      else setFailure(reason === "ADMIN_LOGIN_LIMITED" ? LIMITED : UNCONFIRMED);
    }
    setBusy(false);
  }
  return (
    <main id="main-content">
      <h1 ref={heading} tabIndex={-1}>
        {linking ? "Google OTP 연결" : "인증번호 확인"}
      </h1>
      <p>
        {linking
          ? "처음 로그인하는 관리자 계정이에요. Google OTP 앱에서 QR 코드를 찍은 뒤, 앱에 나온 인증번호 6자리를 입력해 주세요."
          : "Google OTP 앱에 나온 인증번호 6자리를 입력해 주세요."}
      </p>
      {linking && <OtpLink secret={otpSecret} uri={otpUri} />}
      <form
        ref={form}
        className="report-form admin-login"
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        {failure && (
          <Notice tone="error" role="alert">
            {failure}
          </Notice>
        )}
        <TextField
          id="otp-code"
          label="인증번호"
          help={
            error
              ? undefined
              : linking
                ? "앱에 나온 6자리 숫자예요."
                : "30초마다 새 번호로 바뀌어요."
          }
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={error || undefined}
        />
        <button type="submit" disabled={busy}>
          {busy ? "확인 중…" : linking ? "연결하고 로그인" : "로그인"}
        </button>
        {!linking && (
          <p className="admin-login-help">
            휴대전화를 바꿔 인증번호를 볼 수 없다면 서버에서 OTP 연결을 지운 뒤
            다시 로그인해 주세요.
          </p>
        )}
      </form>
      <Link
        to="/admin/login"
        onClick={(event) => {
          event.preventDefault();
          onRestart();
        }}
      >
        처음부터 다시 로그인
      </Link>
    </main>
  );
}

function OtpLink({ secret, uri }: { secret: string; uri: string }) {
  const [toast, setToast] = useState("");
  const groups = secret.match(/.{1,4}/g) ?? [];
  async function copy() {
    let message = "설정 키를 복사했어요.";
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      message = "복사하지 못했어요. 키를 직접 입력해 주세요.";
    }
    setToast(message);
  }
  return (
    <section className="otp-link" aria-label="OTP 앱에 계정 추가">
      <OtpQrCode uri={uri} />
      <div>
        <a className="button otp-open" href={uri}>
          이 휴대전화의 OTP 앱에서 열기
        </a>
        <h2>QR 코드를 찍을 수 없나요?</h2>
        <p>앱에서 설정 키 입력을 고르고 아래 키를 넣어 주세요.</p>
        <p className="otp-key">{groups.join(" ")}</p>
        <button type="button" onClick={() => void copy()}>
          키 복사
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast("")} />}
    </section>
  );
}

function OtpQrCode({ uri }: { uri: string }) {
  const modules = otpQr(uri);
  const path = modules
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")),
    )
    .join("");
  // 둘레의 빈 네 칸은 QR 인식에 필요한 여백이다.
  const side = modules.length + 8;
  return (
    <svg
      className="otp-qr"
      role="img"
      aria-label="Google OTP 연결 QR 코드"
      viewBox={`-4 -4 ${side} ${side}`}
      shapeRendering="crispEdges"
    >
      <path d={path} />
    </svg>
  );
}

function passwordFailure(cause: unknown) {
  if (!(cause instanceof ApiError)) return UNCONFIRMED;
  if (cause.code === "ADMIN_LOGIN_LIMITED") return LIMITED;
  // 길이나 글자가 규칙에 맞지 않아 거절된 값도 틀린 값과 똑같이 알린다.
  return cause.code === "ADMIN_LOGIN_INVALID" || cause.status === 400
    ? "아이디나 비밀번호가 맞지 않아요. 다시 확인해 주세요."
    : UNCONFIRMED;
}

function focusField(form: HTMLFormElement | null, id: string) {
  form?.querySelector<HTMLInputElement>(`#${id}`)?.focus();
}
