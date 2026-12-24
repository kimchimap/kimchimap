import { IngredientIcon } from "../origin/IngredientIcon";
import { kimchiIngredients } from "../origin/kimchi";

/** 프로필 사진. 고른 사진이 없으면 배추 그림을 쓴다. 이름은 옆 글자가 말하므로 그림은 읽지 않는다. */
export function Avatar({
  mediaId,
  source,
  size,
}: {
  mediaId?: string | null | undefined;
  /** 방금 고른 사진처럼 아직 서버 주소가 없는 그림 */
  source?: string | undefined;
  size: 36 | 56 | 96;
}) {
  const image =
    source ??
    (mediaId
      ? `/api/v1/media/${encodeURIComponent(mediaId)}/avatar`
      : undefined);
  return (
    <span className="avatar" data-size={size} aria-hidden="true">
      {image ? (
        <img src={image} alt="" width={size} height={size} />
      ) : (
        <IngredientIcon id={kimchiIngredients.cabbage} />
      )}
    </span>
  );
}
