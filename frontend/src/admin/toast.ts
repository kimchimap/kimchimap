import { createContext, useContext } from "react";

export type ToastContent = {
  message: string;
  action?: { label: string; to: string };
};

export const ToastContext = createContext<(toast: ToastContent) => void>(
  () => {},
);

// 저장한 뒤 양식이 새로 그려져도 알림 띠가 남도록 화면 맨 위에서 띄운다.
export function useAdminToast() {
  return useContext(ToastContext);
}
