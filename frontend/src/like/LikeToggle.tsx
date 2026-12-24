import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { getLikeCount, getLikeStatus, setLike } from "./api";
import { SkeletonWord } from "../ui/Skeleton";

export function LikeToggle({
  restaurantId,
  onChanged,
}: {
  restaurantId: string;
  onChanged?: (saved: boolean) => void;
}) {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const client = useQueryClient();
  const count = useQuery({
    queryKey: ["like-count", restaurantId],
    queryFn: ({ signal }) => getLikeCount(restaurantId, signal),
    retry: false,
  });
  const heart = (className: string) => (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20.5C5.5 16 3 12.7 3 9a4.8 4.8 0 0 1 9-2.3A4.8 4.8 0 0 1 21 9c0 3.7-2.5 7-9 11.5z" />
    </svg>
  );
  const number = count.isPending ? (
    <SkeletonWord />
  ) : count.isError ? null : (
    <span aria-hidden="true">
      {(count.data.count ?? 0).toLocaleString("ko-KR")}
    </span>
  );
  const total = count.isError ? (
    <p className="like-note" aria-live="polite">
      좋아요 수를 불러오지 못했어요.
    </p>
  ) : (
    <p className="sr-only" aria-live="polite">
      {count.isPending
        ? "좋아요 수를 불러오고 있어요."
        : `좋아요 ${count.data.count ?? 0}개`}
    </p>
  );
  const owner = session.member?.id;
  const query = useQuery({
    queryKey: ["private", owner, "like", restaurantId],
    queryFn: ({ signal }) => getLikeStatus(restaurantId, signal),
    enabled: session.status === "authenticated",
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (saved: boolean) => setLike(restaurantId, saved),
    onSuccess: async (_, saved) => {
      onChanged?.(saved);
      // 수를 처음 읽는 도중에 눌렀다면 그 응답은 누르기 전 값이므로 버리고 다시 읽는다.
      await client.cancelQueries({ queryKey: ["like-count", restaurantId] });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["private", owner] }),
        client.invalidateQueries({ queryKey: ["like-count", restaurantId] }),
      ]);
    },
  });
  if (session.status !== "authenticated")
    return (
      <div className="like-toggle">
        <Link
          className="like-button"
          to="/login"
          aria-label="로그인하고 좋아요"
        >
          {heart("like-heart")}
          {number}
        </Link>
        {total}
      </div>
    );
  const saved = Boolean(query.data?.saved);
  return (
    <div className="like-toggle">
      <button
        className="like-button"
        aria-pressed={saved}
        aria-label={saved ? "좋아요 해제" : "좋아요 추가"}
        disabled={query.isPending || query.isError || mutation.isPending}
        onClick={() => mutation.mutate(!saved)}
      >
        {heart(
          `like-heart ${saved ? "is-liked" : ""} ${mutation.isSuccess ? "just-changed" : ""}`,
        )}
        {number}
      </button>
      {total}
      {(query.isError || mutation.isError) && (
        <p className="like-note" role="alert">
          좋아요를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.
        </p>
      )}
      {query.isError && (
        <button className="like-note" onClick={() => void query.refetch()}>
          다시 확인
        </button>
      )}
    </div>
  );
}
