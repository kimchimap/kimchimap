import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ExamplePins, ExampleSearch, ExampleShop } from "./ExamplePieces";

const steps: { title: string; body: string; picture: ReactNode }[] = [
  {
    title: "핀으로 국산 재료를 구분해요",
    body: "배추만, 고춧가루만, 둘 다 국산인 가게의 핀이 서로 달라요.",
    picture: <ExamplePins />,
  },
  {
    title: "조건을 골라 찾아요",
    body: "국산 배추, 국산 고춧가루, 둘 다 국산 가운데 하나를 고르면 맞는 가게만 지도에 남아요.",
    picture: (
      <ul className="example-filter">
        <li>국산 배추</li>
        <li>국산 고춧가루</li>
        <li className="is-selected">둘 다 국산</li>
      </ul>
    ),
  },
  {
    title: "가게를 누르면 근거가 보여요",
    body: "국내산으로 확인된 재료와 확인한 날, 근거를 볼 수 있어요. 마음에 드는 가게는 좋아요를 눌러 모아 두세요.",
    picture: <ExampleShop />,
  },
  {
    title: "없는 가게는 제보해 주세요",
    body: "가게 이름을 검색해 고르면 지도에 표시돼요. ‘이 가게 제보하기’를 누르고 원산지 표시판 사진을 올려 주세요.",
    picture: <ExampleSearch />,
  },
];

// 처음 지도를 볼 때 한 번 뜨고, 목록 아래에서 다시 열 수 있다.
export function Tutorial({ onClose }: { onClose: () => void }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const step = steps[index]!;
  const last = index === steps.length - 1;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  const move = (next: number) => {
    setIndex(next);
    // 단계가 바뀐 것을 화면 낭독기가 읽도록 제목으로 초점을 옮긴다.
    requestAnimationFrame(() => heading.current?.focus());
  };
  return (
    <dialog
      ref={dialog}
      className="tutorial"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="tutorial-picture" aria-hidden="true">
        {step.picture}
      </div>
      <p className="tutorial-count">
        <span className="sr-only">이용 방법 </span>
        {index + 1} / {steps.length}
      </p>
      <h2 id={`${id}-title`} ref={heading} tabIndex={-1}>
        {step.title}
      </h2>
      <p id={`${id}-body`}>{step.body}</p>
      <div className="tutorial-actions">
        {!last && (
          <button type="button" className="tutorial-skip" onClick={onClose}>
            건너뛰기
          </button>
        )}
        {index > 0 && (
          <button type="button" onClick={() => move(index - 1)}>
            이전
          </button>
        )}
        <button
          type="button"
          className="primary-button"
          onClick={() => (last ? onClose() : move(index + 1))}
        >
          {last ? "시작하기" : "다음"}
        </button>
      </div>
    </dialog>
  );
}
