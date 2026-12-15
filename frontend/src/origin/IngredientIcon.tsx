import { cabbageShapes, pepperShapes } from "./ingredient-shapes";
import { kimchiIngredients } from "./kimchi";

const shapes: Record<string, typeof cabbageShapes> = {
  [kimchiIngredients.cabbage]: cabbageShapes,
  [kimchiIngredients.pepper]: pepperShapes,
};

export function IngredientIcon({ id }: { id: string | undefined }) {
  const found = shapes[id ?? ""];
  if (!found) return null;
  return (
    <svg className="ingredient-icon" viewBox="0 0 32 32" aria-hidden="true">
      {found.map((shape) => (
        <path key={shape.d} {...shape} />
      ))}
    </svg>
  );
}
