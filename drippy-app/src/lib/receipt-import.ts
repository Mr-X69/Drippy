import type { GarmentCategory } from "./db";
import { CLOTHING_COLORS } from "./colors";

const rules: [GarmentCategory, RegExp][] = [
  ["tops", /\bdress shirts?\b/i], ["one-piece", /\b(dress(es)?|jumpsuits?|rompers?)\b/i],
  ["bottoms", /\b(pants?|trousers?|jeans?|chinos?|shorts?|skirts?|leggings?)\b/i],
  ["outerwear", /\b(jackets?|coats?|overcoats?|blazers?|trenches?)\b/i],
  ["shoes", /\b(shoes?|sneakers?|boots?|derb(y|ies)|loafers?|sandals?)\b/i],
  ["accessories", /\b(bags?|belts?|hats?|scarves|scarf|totes?)\b/i],
  ["tops", /\b(shirts?|tees?|tops?|hoodies?|sweaters?|blouses?|cardigans?|polos?)\b/i],
];

export function parseReceipt(text: string) {
  return text.split(/\r?\n/).flatMap(line => {
    const name = line.trim();
    const category = rules.find(([, pattern]) => pattern.test(name))?.[0];
    if (!category || /^(subtotal|total|shipping|discount|tax|refund|returned)\b/i.test(name)) return [];
    const words = name.toLowerCase().split(/[^a-z]+/);
    const color = CLOTHING_COLORS.find(c => words.includes(c.name.toLowerCase()));
    return [{ name, category, colorHex: color?.hex ?? "", brand: "" }];
  });
}
