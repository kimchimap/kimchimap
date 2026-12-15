import { kimchiIngredients } from "../origin/kimchi";
import type { Filters } from "./types";

const { cabbage, pepper } = kimchiIngredients;
export const choices = [
  { name: "국산 배추", ingredients: [cabbage] },
  { name: "국산 고춧가루", ingredients: [pepper] },
  { name: "둘 다 국산", ingredients: [cabbage, pepper] },
];
export function filterFor(ingredients: string[]): Filters {
  return {
    groups: [
      {
        ingredients: ingredients.map((ingredientId) => ({
          ingredientId,
          mode: "DOMESTIC",
          countries: [],
          includeMixed: false,
        })),
      },
    ],
  };
}
export const defaultKimchiFilters = filterFor([cabbage, pepper]);

// 검색 조건으로 확인된 재료만 표시한다. 조건에 없는 재료는 국내산으로 추정하지 않는다.
export function domesticIngredients(filters: Filters, groupIndex = 0) {
  const ids = filters.groups?.[groupIndex]?.ingredients
    ?.filter((item) => item.mode === "DOMESTIC" && !item.includeMixed)
    .map((item) => item.ingredientId);
  return [
    { id: cabbage, name: "배추" },
    { id: pepper, name: "고춧가루" },
  ].filter((item) => ids?.includes(item.id));
}
