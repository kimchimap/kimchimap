const pieces = {
  cards: ["card", "card", "card"],
  list: ["row", "row", "row", "row"],
  detail: ["heading", "text", "block", "title", "text", "text", "short"],
  form: ["title", "label", "field", "label", "field", "label", "area"],
  photo: ["photo"],
  more: ["row"],
  "more-cards": ["card"],
};

// 실제 화면의 줄 수에 맞춘 안쪽 막대 수
const bars: Record<string, number> = { card: 4, row: 2 };

export function Skeleton({
  shape,
  label,
}: {
  shape: keyof typeof pieces;
  label: string;
}) {
  return (
    <div className="skeleton">
      <p role="status" className="sr-only">
        {label}
      </p>
      {pieces[shape].map((piece, index) => (
        <div key={index} className={`skeleton-${piece}`} aria-hidden="true">
          {Array.from({ length: bars[piece] ?? 0 }, (_, bar) => (
            <i key={bar} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function SkeletonWord({ label }: { label?: string }) {
  return (
    <>
      <span className="skeleton-word" aria-hidden="true" />
      {label && <span className="sr-only">{label}</span>}
    </>
  );
}
