import type { components } from "../api/generated";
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

// 서버가 지금 국내산으로 확인된 재료만 주므로 모든 칸이 국내산이다.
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
      {origins.map((origin) => (
        <p className="board-cell is-domestic" key={origin.ingredientId}>
          <IngredientIcon id={origin.ingredientId} />
          <span>{origin.ingredientName}</span> <b>국내산</b>
        </p>
      ))}
    </div>
  );
}
