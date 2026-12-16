import { Skeleton } from "../ui/Skeleton";
import { usePrivatePhoto } from "./usePrivatePhoto";

export function PrivatePhoto({
  id,
  index,
  alt,
}: {
  id: string;
  index: number;
  alt?: string;
}) {
  const photo = usePrivatePhoto(id);
  const order = index + 1;
  if (photo.status === "expired")
    return <p>사진 {order}은 보관 기간이 지나 삭제되었어요.</p>;
  if (photo.status === "failed")
    return (
      <div className="photo-failure" role="alert">
        <p>{order}번째 사진을 불러오지 못했어요.</p>
        <button type="button" onClick={photo.retry}>
          다시 시도
        </button>
      </div>
    );
  return photo.status === "ready" ? (
    <img
      className="evidence-photo"
      src={photo.url}
      alt={alt ?? `제출한 원산지 표시판 ${order}`}
    />
  ) : (
    <Skeleton shape="photo" label={`${order}번째 사진을 불러오고 있어요.`} />
  );
}
