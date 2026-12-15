import { useSyncExternalStore } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { sessionSnapshot, subscribeSession } from "../auth/session";
import { getLikes } from "./api";
import { LikeToggle } from "./LikeToggle";
import { Skeleton } from "../ui/Skeleton";

export function LikesPage() {
  const session = useSyncExternalStore(subscribeSession, sessionSnapshot);
  const query = useInfiniteQuery({
    queryKey: ["private", session.member?.id, "likes"],
    queryFn: ({ pageParam, signal }) => getLikes(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: session.status === "authenticated",
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items ?? []) ?? [];
  return (
    <main id="main-content">
      <h1>내가 좋아요한 가게</h1>
      {session.status === "loading" || session.status === "unknown" ? (
        <Skeleton shape="list" label="로그인을 확인하고 있어요." />
      ) : session.status !== "authenticated" ? (
        <p>
          좋아요를 보려면 <Link to="/login">로그인</Link>해 주세요.
        </p>
      ) : query.isPending ? (
        <Skeleton shape="list" label="좋아요를 불러오고 있어요." />
      ) : query.isError ? (
        <div role="alert">
          좋아요를 불러오지 못했어요.
          <button onClick={() => void query.refetch()}>다시 시도</button>
        </div>
      ) : (
        <>
          {items.length === 0 && (
            <p>
              아직 좋아요한 가게가 없어요. 마음에 드는 가게에 좋아요를 눌러
              보세요.
            </p>
          )}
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
                  <LikeToggle restaurantId={item.restaurantId} />
                )}
              </li>
            ))}
          </ul>
          {query.isFetchingNextPage && (
            <Skeleton shape="more" label="더 불러오고 있어요." />
          )}
          {query.hasNextPage && (
            <button
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              더 보기
            </button>
          )}
        </>
      )}
    </main>
  );
}
