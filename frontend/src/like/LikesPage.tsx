import { useState, useSyncExternalStore } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Link } from "react-router";
import { MemberGate } from "../auth/MemberGate";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { getLikes, setLike } from "./api";
import { LikeToggle } from "./LikeToggle";
import { Notice } from "../ui/Notice";
import { Skeleton } from "../ui/Skeleton";
import { StatePanel } from "../ui/StatePanel";
import { Toast } from "../ui/Toast";

export function LikesPage() {
  return (
    <main id="main-content">
      <h1>내가 좋아요한 가게</h1>
      <MemberGate signedOutTitle="좋아요를 보려면 로그인해 주세요">
        <Likes />
      </MemberGate>
    </main>
  );
}

function Likes() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const client = useQueryClient();
  const owner = session.member?.id;
  const [removed, setRemoved] = useState<string | null>(null);
  const query = useInfiniteQuery({
    queryKey: ["private", owner, "likes"],
    queryFn: ({ pageParam, signal }) => getLikes(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
  const restore = useMutation({
    mutationFn: (restaurantId: string) => setLike(restaurantId, true),
    onSuccess: async (_, restaurantId) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["private", owner] }),
        client.invalidateQueries({ queryKey: ["like-count", restaurantId] }),
      ]);
    },
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  if (query.isPending)
    return <Skeleton shape="list" label="좋아요를 불러오고 있어요." />;
  if (query.isError)
    return (
      <StatePanel
        role="alert"
        title="좋아요를 불러오지 못했어요"
        description="잠시 후 다시 시도해 주세요."
      >
        <button type="button" onClick={() => void query.refetch()}>
          다시 시도
        </button>
      </StatePanel>
    );
  return (
    <>
      {restore.isError && (
        <Notice tone="error" role="alert">
          좋아요를 되돌리지 못했어요. 잠시 후 가게 상세에서 다시 눌러 주세요.
        </Notice>
      )}
      {items.length === 0 ? (
        <StatePanel
          title="아직 좋아요한 가게가 없어요"
          description="마음에 드는 가게에 좋아요를 눌러 보세요."
        >
          <Link className="primary-button" to="/">
            지도에서 가게 찾기
          </Link>
        </StatePanel>
      ) : (
        <ul className="saved-restaurants">
          {items.map((item) => (
            <li key={item.restaurantId}>
              <h2>
                <Link to={`/restaurants/${item.restaurantId}`}>
                  {item.name}
                </Link>
              </h2>
              <p>{item.address}</p>
              {item.restaurantId && (
                <LikeToggle
                  restaurantId={item.restaurantId}
                  onChanged={(saved) => {
                    restore.reset();
                    setRemoved(saved ? null : item.restaurantId!);
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {query.isFetchingNextPage && (
        <Skeleton shape="more" label="더 불러오고 있어요." />
      )}
      {query.hasNextPage && (
        <button
          type="button"
          className="more-button"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          더 보기
        </button>
      )}
      {removed && (
        <Toast
          key={removed}
          message="좋아요를 해제했어요."
          actionLabel="되돌리기"
          onAction={() => {
            restore.mutate(removed);
            setRemoved(null);
          }}
          onClose={() => setRemoved(null)}
        />
      )}
    </>
  );
}
