import { useEffect, useRef, useState, type ReactNode } from "react";

/** 화면에 들어올 때 한 번만 떠오르는 구역. 관찰을 못 하는 환경에서는 처음부터 보여 준다. */
export function Reveal({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const node = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  useEffect(() => {
    const element = node.current;
    if (shown || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
      },
      { threshold: 0.25 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [shown]);
  return (
    <section
      ref={node}
      className={`${className} reveal${shown ? " is-shown" : ""}`}
    >
      {children}
    </section>
  );
}
