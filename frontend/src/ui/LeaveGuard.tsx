import { useCallback, useEffect, type RefObject } from "react";
import { useBlocker } from "react-router";
import { ConfirmDialog } from "./ConfirmDialog";

// 적은 내용이 있을 때 다른 화면으로 가거나 창을 닫으려 하면 한 번 묻는다.
export function LeaveGuard({
  active,
  released,
  title,
}: {
  active: boolean;
  released: RefObject<boolean>;
  title: string;
}) {
  const blocker = useBlocker(
    useCallback(() => active && !released.current, [active, released]),
  );
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (released.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active, released]);
  return (
    <ConfirmDialog
      open={blocker.state === "blocked"}
      title={title}
      description="지금 나가면 적은 내용과 올린 사진이 사라져요."
      cancelLabel="계속 작성"
      confirmLabel="나가기"
      onCancel={() => blocker.reset?.()}
      onConfirm={() => blocker.proceed?.()}
    />
  );
}
