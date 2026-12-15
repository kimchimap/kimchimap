import type { components } from "../api/generated";
import { classifications } from "../report/api";
import { IngredientIcon } from "./IngredientIcon";

type Origin = NonNullable<components["schemas"]["Scope"]["origins"]>[number];

export function MatchedBoard({
  name,
  usage,
  ingredients,
}: {
  name: string;
  usage: string;
  ingredients: { id: string; name: string }[];
}) {
  return (
    <span className="origin-board">
      <span className="board-title">
        {name} <span>{usage}</span>
      </span>
      {ingredients.map((ingredient) => (
        <span className="board-cell is-domestic" key={ingredient.id}>
          <IngredientIcon id={ingredient.id} />
          <span>{ingredient.name}</span> <b>국내산</b>
        </span>
      ))}
    </span>
  );
}

// 현재 공개 중인 대표 근거만 원산지로 읽히게 하고, 상충·만료는 상태로 표시한다.
function boardValue(origin: Origin) {
  if (origin.status === "DISPUTED") return { text: "기록이 서로 달라요" };
  if (origin.status === "EXPIRED") return { text: "기간이 지났어요" };
  const claim = origin.claims?.find(
    (item) => item.id === origin.selectedRecordId,
  );
  if (origin.status !== "CURRENT" || !claim) return { text: "확인이 필요해요" };
  return {
    text: classifications[claim.classification ?? ""] ?? "미확인",
    domestic: claim.classification === "DOMESTIC",
  };
}

export function OriginBoard({
  name,
  usage,
  origins,
}: {
  name: string;
  usage: string;
  origins: Origin[];
}) {
  return (
    <div className="origin-board large">
      <p className="board-title">
        {name} <span>{usage}</span>
      </p>
      {origins.map((origin) => {
        const value = boardValue(origin);
        return (
          <p
            className={`board-cell ${value.domestic ? "is-domestic" : ""}`}
            key={origin.ingredientId}
          >
            <IngredientIcon id={origin.ingredientId} />
            <span>{origin.ingredientName}</span> <b>{value.text}</b>
          </p>
        );
      })}
    </div>
  );
}
