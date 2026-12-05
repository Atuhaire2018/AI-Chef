import { AIRecipe } from "../types";

/** Deterministic ID from the recipe name, so saves survive re-searches. */
export function stableId(name: string): string {
  let h = 5381;
  for (const c of name.toLowerCase().trim()) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return `r_${(h >>> 0).toString(36)}`;
}

/** Coerce any recipe shape (AI, curated, Firestore, SQL) into a safe AIRecipe. */
export function normalizeRecipe(r: any): AIRecipe {
  return {
    id: stableId(r?.name ?? "untitled"),
    name: r?.name ?? "Untitled",
    emoji: r?.emoji || "🍽️",
    imageUrl: r?.imageUrl,
    time: Number(r?.time) || 30,
    difficulty: r?.difficulty || "Medium",
    cuisine: r?.cuisine || "International",
    dietaryTags: r?.dietaryTags ?? [],
    servings: r?.servings || 2,
    desc: r?.desc || "",
    overview: r?.overview || r?.desc || "",
    marketPrice: r?.marketPrice || "",
    youtubeQuery: r?.youtubeQuery,
    used: r?.used ?? [],
    missing: r?.missing ?? [],
    allIngs: r?.allIngs ?? [],
    steps: r?.steps ?? r?.instructions ?? [],
    nutritional: r?.nutritional,
  };
}
