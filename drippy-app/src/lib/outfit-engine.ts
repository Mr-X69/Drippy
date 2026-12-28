import { describeColor, type PaletteFamily } from "./colors";
import type { WardrobeItem } from "./db";
import type { WeatherData } from "./weather";

export type OutfitOccasion =
  | "casual"
  | "college"
  | "work"
  | "dinner"
  | "gym"
  | "outing"
  | "formal"
  | "rest";

export type GarmentRole =
  | "top"
  | "bottom"
  | "footwear"
  | "one_piece"
  | "outerwear"
  | "accessory";

export interface OutfitPieceAssignment {
  role: GarmentRole;
  item: WardrobeItem;
}

export interface CuratedOutfit {
  id?: string;
  structure: "standard" | "one_piece" | "layered" | "partial_top_bottom";
  occasion: OutfitOccasion;
  pieces: OutfitPieceAssignment[];
  top?: WardrobeItem;
  bottom?: WardrobeItem;
  footwear?: WardrobeItem;
  onePiece?: WardrobeItem;
  outerwear?: WardrobeItem;
  accessory?: WardrobeItem;
  harmonyScore: number; // 0.0 to 10.0 scale
  harmonyPercentage: number; // 0 to 100%
  breakdown: {
    colorScore: number; // 0 to 35
    formalityScore: number; // 0 to 35
    weatherScore: number; // 0 to 20
    bonusScore: number; // 0 to 10
  };
  reasoning: string;
  isPartial?: boolean;
  missingCategory?: "footwear" | "bottoms" | "tops";
  missingReason?: "absent" | "in_laundry";
  missingExplanation?: string;
}

export interface OutfitRecommendationResult {
  success: boolean;
  outfit?: CuratedOutfit;
  error?: string;
  reasonCode?:
    | "EMPTY_INVENTORY"
    | "INSUFFICIENT_CLEAN_ITEMS"
    | "MISSING_FOOTWEAR"
    | "MISSING_TOPS_OR_BOTTOMS"
    | "NO_ACTIVEWEAR_FOR_GYM"
    | "NO_VALID_COMBINATIONS"
    | "PARTIAL_OUTFIT";
  isPartial?: boolean;
  missingCategory?: "footwear" | "bottoms" | "tops";
  missingReason?: "absent" | "in_laundry";
}

/**
 * Normalizes user-entered category strings to canonical GarmentRole
 */
export function normalizeCategoryToRole(category: string, subCategory?: string): GarmentRole | "unknown" {
  const cat = (category || "").toLowerCase().trim();
  const sub = (subCategory || "").toLowerCase().trim();

  const explicit: Record<string, GarmentRole> = {
    tops: "top", top: "top", bottoms: "bottom", bottom: "bottom", shoes: "footwear",
    footwear: "footwear", outerwear: "outerwear", accessories: "accessory", accessory: "accessory",
  };
  if (explicit[cat]) return explicit[cat];

  if (
    cat === "one-piece" ||
    cat === "one_piece" ||
    cat === "dress" ||
    cat === "dresses" ||
    cat === "jumpsuit" ||
    cat === "jumpsuits" ||
    /\b(dress|jumpsuit)\b/.test(sub) && !sub.includes("shirt")
  ) {
    return "one_piece";
  }
  if (cat === "tops" || cat === "top" || sub.includes("shirt") || sub.includes("tee")) {
    return "top";
  }
  if (cat === "bottoms" || cat === "bottom" || sub.includes("trouser") || sub.includes("pants") || sub.includes("shorts")) {
    return "bottom";
  }
  if (cat === "shoes" || cat === "footwear" || cat.includes("sneaker") || sub.includes("sneaker") || sub.includes("derby") || sub.includes("boot")) {
    return "footwear";
  }
  if (cat === "outerwear" || cat.includes("jacket") || sub.includes("coat") || sub.includes("jacket") || sub.includes("trench")) {
    return "outerwear";
  }
  if (cat === "accessories" || cat === "accessory" || cat.includes("bag") || sub.includes("bag") || sub.includes("tote")) {
    return "accessory";
  }

  // Fallback heuristics
  if (cat.includes("pant") || cat.includes("denim") || cat.includes("skirt")) return "bottom";
  if (cat.includes("boot") || cat.includes("shoe")) return "footwear";
  if (cat.includes("coat") || cat.includes("jacket")) return "outerwear";
  if (/shirt|tee|blouse|sweater|hoodie|tank|polo/.test(cat)) return "top";
  return "unknown";
}

/**
 * Formality Classification
 */
export type FormalityLevel = "activewear" | "casual" | "smart_casual" | "formal";

export function getGarmentFormality(item: WardrobeItem): FormalityLevel {
  const tags = (item.tags || []).map((t) => t.toLowerCase());
  const sub = (item.subCategory || "").toLowerCase();
  const name = (item.name || "").toLowerCase();

  const explicit = item.formality?.toLowerCase().trim().replace(/[ -]/g, "_");
  if (explicit === "activewear" || explicit === "casual" || explicit === "smart_casual" || explicit === "formal") return explicit;

  const isActive =
    tags.some((t) => t === "gym" || t === "activewear" || t === "athletic" || t === "training" || t === "running") ||
    sub.includes("athletic") ||
    sub.includes("training") ||
    sub.includes("running") ||
    name.includes("seamless") ||
    name.includes("pump cover") ||
    name.includes("linerless") ||
    name.includes("metcon");

  if (isActive) return "activewear";

  const isFormal =
    tags.some((t) => t === "formal" || t === "tailored" || t === "business") ||
    sub.includes("tailoring") ||
    sub.includes("suit") ||
    sub.includes("blazer") ||
    sub.includes("derby") ||
    name.includes("wool trousers") ||
    name.includes("overcoat");

  if (isFormal) return "formal";

  const isSmartCasual =
    tags.some((t) => t === "smart" || t === "editorial" || t === "luxury") ||
    sub.includes("knitwear") ||
    sub.includes("collar") ||
    sub.includes("linen") ||
    sub.includes("denim") ||
    name.includes("cashmere") ||
    name.includes("camp collar") ||
    name.includes("derby");

  if (isSmartCasual) return "smart_casual";

  return "casual";
}

/**
 * Color Family Classification for Deterministic Harmony
 */
export type ColorFamily = PaletteFamily | "unknown" | "warm_accent" | "cool_accent";

export function mapColorToFamily(value?: string): ColorFamily {
  if (value?.toLowerCase() === "#f5f5dc") return "earth_beige"; // legacy beige swatch
  return describeColor(value)?.family ?? "unknown";
}

/**
 * Deterministic Color Harmony Calculation between garment color families (0 to 35 pts)
 */
export function evaluateColorHarmony(families: ColorFamily[]): { score: number; reasoning: string } {
  if (families.length === 0) return { score: 25, reasoning: "Neutral color balance." };

  const neutrals: ColorFamily[] = ["black", "white", "grey", "earth_beige"];
  const allNeutral = families.every((f) => neutrals.includes(f));
  const uniqueFamilies = Array.from(new Set(families));

  // Monochromatic or clean single family with neutrals
  if (uniqueFamilies.length === 1) {
    return {
      score: 33,
      reasoning: `Sophisticated monochromatic ${uniqueFamilies[0].replace("_", " ")} palette.`,
    };
  }

  // All neutrals (e.g. Alabaster top + Slate trousers + White sneakers)
  if (allNeutral) {
    return {
      score: 34,
      reasoning: "Disciplined quiet-luxury neutral palette with subtle value contrast.",
    };
  }

  // Neutral anchor + 1 accent tone (e.g., Cream top + Navy denim or Mustard top + Slate trousers)
  const nonNeutrals = families.filter((f) => !neutrals.includes(f));
  if (nonNeutrals.length === 1) {
    return {
      score: 32,
      reasoning: `Clean focal ${nonNeutrals[0].replace("_", " ")} balanced by grounding neutral foundations.`,
    };
  }

  // Classic complementary pairs (Forest Green + Earth Beige, Navy Blue + Earth Beige)
  const hasForestAndEarth = families.includes("forest_green") && families.includes("earth_beige");
  const hasNavyAndEarth = families.includes("navy_blue") && families.includes("earth_beige");
  const hasForestAndBlack = families.includes("forest_green") && families.includes("black");

  if (hasForestAndEarth || hasNavyAndEarth || hasForestAndBlack) {
    return {
      score: 31,
      reasoning: "Harmonious complementary earth and natural tones with rich visual depth.",
    };
  }

  // Multiple competing non-neutral accents without neutral anchor
  if (nonNeutrals.length >= 3) {
    return {
      score: 18,
      reasoning: "Competing high-saturation accent colors without sufficient neutral balance.",
    };
  }

  // Multiple accent clash check (e.g. warm red + forest green without neutral dominance)
  const hasWarmAndCool = families.includes("warm_accent") && (families.includes("forest_green") || families.includes("cool_accent"));
  if (hasWarmAndCool && !allNeutral) {
    return {
      score: 20,
      reasoning: "High-contrast dynamic palette with contrasting tonal temperatures.",
    };
  }

  return {
    score: 28,
    reasoning: "Balanced, coordinated palette with cohesive tonal transitions.",
  };
}

/**
 * Formality and Occasion Suitability (0 to 35 pts)
 */
export function evaluateFormalityMatch(
  pieces: WardrobeItem[],
  occasion: OutfitOccasion
): { score: number; isValid: boolean; reasoning: string } {
  const formalities = pieces.map(getGarmentFormality);

  // Strict Gym Rule: activewear only
  if (occasion === "gym") {
    const nonActive = pieces.filter((p) => getGarmentFormality(p) !== "activewear");
    if (nonActive.length > 0) {
      return {
        score: 0,
        isValid: false,
        reasoning: `Gym slot strictly requires activewear. Non-athletic item '${nonActive[0].name}' rejected.`,
      };
    }
    return {
      score: 35,
      isValid: true,
      reasoning: "All selected pieces are classified as activewear.",
    };
  }

  // For non-gym occasions, athletic gym shorts/tees should not be paired with formal derbies or tailored coats
  const hasActivewear = formalities.includes("activewear");
  const hasFormal = formalities.includes("formal");

  if (hasActivewear && hasFormal) {
    return {
      score: 10,
      isValid: false,
      reasoning: "Formality conflict: activewear cannot be paired with formal tailored pieces.",
    };
  }

  if (occasion === "formal" && (hasActivewear || !hasFormal)) {
    return { score: 0, isValid: false, reasoning: "Formality conflict: choose tailored formal pieces." };
  }

  if (occasion === "work" || occasion === "formal") {
    if (hasActivewear) {
      return {
        score: 5,
        isValid: false,
        reasoning: "Activewear is not suitable for work environment.",
      };
    }
    const formalBonus = formalities.filter((f) => f === "formal" || f === "smart_casual").length * 5;
    return {
      score: Math.min(35, 25 + formalBonus),
      isValid: true,
      reasoning: "Selected pieces meet the occasion’s formality constraints.",
    };
  }

  if (occasion === "college") {
    if (hasFormal && formalities.length > 2) {
      return {
        score: 26,
        isValid: true,
        reasoning: "Elevated campus styling blending tailored structure with daily versatility.",
      };
    }
    return {
      score: 33,
      isValid: true,
      reasoning: "Selected pieces fit a campus occasion.",
    };
  }

  if (occasion === "dinner") {
    if (hasActivewear) {
      return {
        score: 5,
        isValid: false,
        reasoning: "Activewear is incompatible with dinner occasion.",
      };
    }
    return {
      score: 32,
      isValid: true,
      reasoning: "Selected pieces meet the dinner formality rules.",
    };
  }

  // Default / Casual
  return {
    score: 30,
    isValid: true,
    reasoning: "Selected pieces fit a casual occasion.",
  };
}

/**
 * Weather Suitability Evaluation (0 to 20 pts)
 */
export function evaluateWeatherSuitability(
  pieces: WardrobeItem[],
  weather: WeatherData | null
): { score: number; reasoning: string } {
  if (!weather) {
    return {
      score: 15,
      reasoning: "Weather context unconfigured; Timeless seasonal balance is unverified.",
    };
  }

  const temp = weather.temperature;
  const isRaining =
    weather.category === "rain" ||
    weather.category === "thunderstorm" ||
    (weather.precipitation !== undefined && weather.precipitation > 0);
  let score = 15;
  const notes: string[] = [];

  const hasOuterwear = pieces.some((p) => normalizeCategoryToRole(p.category, p.subCategory) === "outerwear");
  const hasShorts = pieces.some((p) => {
    const sub = (p.subCategory || "").toLowerCase();
    const name = (p.name || "").toLowerCase();
    return sub.includes("short") || name.includes("short");
  });
  const hasHeavyLayer = pieces.some((p) => {
    const name = (p.name || "").toLowerCase();
    const tags = (p.tags || []).map((t) => t.toLowerCase());
    return name.includes("overcoat") || name.includes("trench") || tags.includes("winter");
  });

  // Hot weather (> 25°C)
  if (temp > 25) {
    if (hasHeavyLayer) {
      score -= 10;
      notes.push(`Heavy outerwear penalised in warm heat (${temp}°C).`);
    } else {
      score += 2;
      notes.push(`Lightweight & breathable fabrics are useful in warm conditions (${temp}°C).`);
    }
  } else if (temp < 16) {
    // Cold weather (< 16°C)
    if (hasShorts) {
      score -= 10;
      notes.push(`Shorts discouraged in cool weather (${temp}°C).`);
    }
    if (hasOuterwear || hasHeavyLayer) {
      score += 2;
      notes.push(`An extra layer is useful in cool conditions (${temp}°C).`);
    } else {
      notes.push(`At ${temp}°C, consider adding an outer layer.`);
    }
  } else {
    notes.push(`Temperate conditions at ${temp}°C.`);
  }

  if (isRaining) {
    if (hasOuterwear) {
      score += 2;
      notes.push("Includes outerwear for rain; check its water resistance.");
    } else {
      notes.push("Rainy weather detected; consider carrying an umbrella or water-resistant layer.");
    }
  }

  return {
    score: Math.min(20, Math.max(5, score)),
    reasoning: notes.join(" "),
  };
}

/**
 * Deterministic Single Outfit Generator
 * Evaluates candidate pieces from the inventory, scores combinations, and returns the highest-scoring match.
 */

export type RecommendationMode = "everyday" | "creative";

function scorePalette(colors: NonNullable<ReturnType<typeof describeColor>>[], mode: RecommendationMode) {
  if (colors.length < 2) return { score: 16, reasoning: "Too few recorded colors for a palette comparison." };
  const accents = colors.filter(c => !c.neutral && c.hue !== null);
  const contrast = Math.max(...colors.map(c => c.lightness)) - Math.min(...colors.map(c => c.lightness));
  const angles = accents.flatMap((a, i) => accents.slice(i + 1).map(b => {
    const d = Math.abs(a.hue! - b.hue!);
    return Math.min(d, 360 - d);
  }));
  const span = Math.max(0, ...angles);
  const relationship = accents.length === 0 ? "neutral palette" : accents.length === 1 ? "neutral balance with one accent"
    : span < 18 ? "monochromatic hues" : span < 60 ? "analogous hues"
    : span >= 158 ? "complementary contrast" : span >= 135 ? "near-complementary contrast" : "mixed hues";
  const split = angles.filter(d => d >= 125 && d <= 168).length >= 2 && angles.some(d => d >= 30 && d <= 85);
  const tendencies = new Set(accents.map(c => c.tendency));
  const temperatureContrast = tendencies.has("warm") && tendencies.has("cool");
  const boldCount = accents.filter(c => c.chroma >= 0.14).length;
  const creative = mode === "creative";
  const hueBonus = creative ? (span >= 125 || split ? 9 : span >= 22 ? 6 : 1)
    : accents.length <= 1 || span < 60 ? 9 : colors.some(c => c.neutral) ? 6 : 2;
  const contrastBonus = Math.min(5, Math.round(contrast * (creative ? 9 : 8)));
  return {
    score: Math.min(35, 20 + hueBonus + contrastBonus + (creative && temperatureContrast || !creative && !temperatureContrast ? 1 : 0) - (boldCount >= 3 && !creative ? 4 : 0)),
    reasoning: `The recorded colors give ${split ? "split-complementary contrast" : relationship} with ${contrast > 0.4 ? "strong" : "subtle"} light–dark contrast.${temperatureContrast ? " Warm and cool tones alternate." : ""}`,
  };
}

function isAvailable(item: WardrobeItem) {
  return Number.isSafeInteger(item.id) && item.id! > 0 && item.laundryStatus !== "in_wash"
    && !(item as WardrobeItem & { inLaundry?: boolean }).inLaundry;
}

type OutfitOptions = {
  inventory: WardrobeItem[];
  occasion?: OutfitOccasion;
  weather?: WeatherData | null;
  anchorItemId?: number;
  requiredItemIds?: number[];
  allowedRoles?: GarmentRole[];
  preferAlternativeStructures?: boolean;
  mode?: RecommendationMode;
  previousOutfits?: number[][];
  avoidRepeatCore?: boolean;
  replaceOutfit?: number[];
};

export function generateDeterministicOutfit(options: OutfitOptions): OutfitRecommendationResult {
  const { inventory, occasion = "casual", weather = null, mode = "everyday", previousOutfits = [] } = options;
  const fail = (reasonCode: OutfitRecommendationResult["reasonCode"], error: string) => ({ success: false, reasonCode, error });
  if (occasion === "rest") return fail("NO_VALID_COMBINATIONS", "Choose an occasion to plan an outfit for this rest day.");
  if (!inventory.length) return fail("EMPTY_INVENTORY", "Your wardrobe is empty.");
  const clean = inventory.filter(isAvailable);
  if (!clean.length) return fail("INSUFFICIENT_CLEAN_ITEMS", "No clean wardrobe pieces available.");
  const roleOf = (p: WardrobeItem) => normalizeCategoryToRole(p.category, p.subCategory);
  const required = new Set(options.requiredItemIds);
  if (options.anchorItemId !== undefined) required.add(options.anchorItemId);
  const locked = new Map<GarmentRole, WardrobeItem>();
  for (const id of required) {
    const item = clean.find(piece => piece.id === id);
    const role = item ? roleOf(item) : "unknown";
    if (!item || role === "unknown" || locked.has(role)) return fail("NO_VALID_COMBINATIONS", "A required piece is unavailable or conflicts with another locked role.");
    locked.set(role, item);
  }
  const counts = new Map<number, number>();
  const signature = (ids: number[]) => [...ids].sort((a,b) => a-b).join(",");
  const seen = new Set(previousOutfits.map(signature));
  const replaced = options.replaceOutfit?.length ? signature(options.replaceOutfit) : undefined;
  for (const id of previousOutfits.flat()) counts.set(id, (counts.get(id) ?? 0) + 1);
  const useCount = (p: WardrobeItem) => counts.get(p.id!) ?? 0;
  const pools = new Map<GarmentRole, WardrobeItem[]>();
  for (const p of clean) {
    const role = roleOf(p);
    if (role === "unknown") continue;
    if (options.allowedRoles && !options.allowedRoles.includes(role)) continue;
    if (occasion === "gym" && getGarmentFormality(p) !== "activewear") continue;
    if (["dinner", "formal", "work"].includes(occasion) && getGarmentFormality(p) === "activewear") continue;
    if (locked.has(role) && locked.get(role)?.id !== p.id) continue;
    const list = pools.get(role) ?? [];
    list.push(p);
    pools.set(role, list);
  }
  // Keep uncommon colors and low-use pieces represented before scoring combinations.
  for (const [role, list] of pools) {
    const formalPriority = (p: WardrobeItem) => Number(occasion === "formal" && getGarmentFormality(p) === "formal");
    list.sort((a,b) => formalPriority(b)-formalPriority(a) || useCount(a)-useCount(b) || Number(b.favorite)-Number(a.favorite) || a.id!-b.id!);
    if (list.length <= 8) continue;
    const byColor = new Map<string, WardrobeItem>();
    for (const item of list) if (!byColor.has(item.color)) byColor.set(item.color, item);
    pools.set(role, [...new Set([...byColor.values(), ...list])].slice(0,8));
  }
  const pool = (role: GarmentRole) => pools.get(role) ?? [];
  const hasBase = pool("one_piece").length || (pool("top").length && pool("bottom").length);
  if (!hasBase) return fail(occasion === "gym" ? "NO_ACTIVEWEAR_FOR_GYM" : "MISSING_TOPS_OR_BOTTOMS", "Insufficient wardrobe pieces. Add a compatible top and bottom, or a one-piece garment.");
  const shoes = pool("footwear");
  if (occasion === "gym" && !shoes.length) return fail("NO_ACTIVEWEAR_FOR_GYM", "Add clean activewear footwear for training.");
  const footwearInLaundry = inventory.some(p => roleOf(p) === "footwear" && !isAvailable(p));
  const missingReason = footwearInLaundry ? "in_laundry" : "absent";
  const missingExplanation = footwearInLaundry ? "Footwear is in laundry." : "No compatible footwear available.";
  const cache = new Map(clean.map(p => [p.id, [describeColor(p.color), describeColor(p.secondaryColor)].filter(c => c != null)]));
  const features = new Map(clean.map(item => {
    const text = [item.name, item.subCategory, ...item.tags].join(" ").toLowerCase();
    return [item.id, {
      relaxed: /oversized|boxy|wide.leg|relaxed/.test(text),
      slim: /slim|fitted|tapered/.test(text),
      pattern: item.pattern?.trim().toLowerCase(),
      texture: /cable.knit|corduroy|ribbed|suede|velvet/.test(text),
    }];
  }));
  let best: CuratedOutfit | undefined;
  let highest = -Infinity;
  const consider = (base: WardrobeItem[], shoe: WardrobeItem | undefined, includeOptional: boolean) => {
    const items = [...base, ...(shoe ? [shoe] : [])];
    for (const role of ["outerwear", "accessory"] as const) {
      const desired = locked.has(role) || includeOptional && (role === "outerwear" ? Boolean(weather && weather.temperature < 16) : mode === "creative");
      if (desired && pool(role)[0]) items.push(pool(role)[0]);
    }
    const ids = items.map(p => p.id!);
    if (new Set(ids).size !== ids.length || [...required].some(id => !ids.includes(id))) return;
    const formality = evaluateFormalityMatch(items, occasion);
    if (!formality.isValid) return;
    const colors = items.flatMap(p => cache.get(p.id) ?? []);
    const color = scorePalette(colors, mode);
    const conditions = evaluateWeatherSuitability(items, weather);
    const favorite = Math.min(10, items.filter(p => p.favorite).length * 4);
    const known = items.map(p => features.get(p.id)!);
    const patterns = new Set(known.map(f => f.pattern).filter(p => p && !["solid","plain","unknown"].includes(p)));
    const balancedFit = base.length === 2 && (features.get(base[0].id)!.relaxed && features.get(base[1].id)!.slim
      || features.get(base[0].id)!.slim && features.get(base[1].id)!.relaxed);
    const seasonal = weather && items.some(p => p.season.some(s => s.toLowerCase() === (weather.temperature < 12 ? "winter" : weather.temperature > 25 ? "summer" : "")));
    const details = balancedFit ? "A fitted piece balances the relaxed cut." : "";
    const bonusScore = Math.min(10, Math.max(0, favorite + (balancedFit ? 3 : 0) + (seasonal ? 2 : 0)
      + (mode === "creative" && known.some(f => f.texture) ? 2 : 0) - (mode === "everyday" && patterns.size > 1 ? 3 : 0)));
    const score = color.score + formality.score + conditions.score + bonusScore;
    const pieces = items.map(item => ({ role: roleOf(item) as GarmentRole, item }));
    const onePiece = pieces.find(p => p.role === "one_piece")?.item;
    const optionalBonus = mode === "creative" && pieces.some(p => p.role === "accessory") ? 1 : 0;
    const repetitionIds = options.avoidRepeatCore ? [...base, ...(shoe ? [shoe] : [])].map(p => p.id!) : ids;
    const key = signature(repetitionIds);
    const rank = score + optionalBonus - (seen.has(key) ? 250 : 0) - (key === replaced ? 120 : 0)
      - 3 * items.reduce((sum,p) => sum + useCount(p),0) / items.length
      + (onePiece && options.preferAlternativeStructures ? 2 : 0);
    if (rank <= highest) return;
    highest = rank;
    const outerwear = pieces.find(p => p.role === "outerwear")?.item;
    best = {
      pieces, top: onePiece ? undefined : base[0], bottom: onePiece ? undefined : base[1],
      onePiece, footwear: shoe, outerwear, accessory: pieces.find(p => p.role === "accessory")?.item,
      occasion, structure: onePiece ? "one_piece" : !shoe ? "partial_top_bottom" : outerwear ? "layered" : "standard",
      harmonyScore: score / 10, harmonyPercentage: score,
      breakdown: { colorScore: color.score, formalityScore: formality.score, weatherScore: conditions.score, bonusScore },
      reasoning: [color.reasoning,formality.reasoning,conditions.reasoning,details,!shoe && missingExplanation].filter(Boolean).join(" "),
      isPartial: !shoe, missingCategory: !shoe ? "footwear" : undefined,
      missingReason: !shoe ? missingReason : undefined, missingExplanation: !shoe ? missingExplanation : undefined,
    };
  };
  const tryBase = (base: WardrobeItem[], shoe?: WardrobeItem) => {
    consider(base, shoe, false);
    if ((weather && weather.temperature < 16 && pool("outerwear").length) || (mode === "creative" && pool("accessory").length)) consider(base, shoe, true);
  };
  for (const shoe of shoes.length ? shoes : [undefined]) {
    for (const dress of pool("one_piece")) tryBase([dress],shoe);
    for (const top of pool("top")) for (const bottom of pool("bottom")) tryBase([top,bottom],shoe);
  }
  const outfit = best as CuratedOutfit | undefined;
  if (!outfit) return fail("NO_VALID_COMBINATIONS", "No compatible outfit satisfies the selected constraints.");
  const validation = validateOutfitAgainstInventory(outfit, inventory, occasion);
  if (!validation.isValid) return fail("NO_VALID_COMBINATIONS", validation.error ?? "Invalid outfit.");
  return { success: true, outfit, isPartial: outfit.isPartial, reasonCode: outfit.isPartial ? "PARTIAL_OUTFIT" : undefined,
    missingCategory: outfit.missingCategory, missingReason: outfit.missingReason };
}

type ValidationInput = Partial<Pick<CuratedOutfit,"top"|"bottom"|"footwear"|"onePiece"|"outerwear"|"accessory"|"isPartial">>
  & Partial<Record<"topId"|"bottomId"|"footwearId"|"onePieceId"|"outerwearId"|"accessoryId", number>>;

export function validateOutfitAgainstInventory(outfit: ValidationInput, inventory: WardrobeItem[], occasion: OutfitOccasion = "casual"):
  { isValid: boolean; error?: string; errors: string[]; verifiedItems?: WardrobeItem[] } {
  const roles = { top:"top", bottom:"bottom", footwear:"footwear", onePiece:"one_piece", outerwear:"outerwear", accessory:"accessory" } as const;
  const verified: WardrobeItem[] = [];
  const used = new Set<number>();
  const assigned = new Set<GarmentRole>();
  const failure = (error: string) => ({ isValid:false, error, errors:[error] });
  for (const key of Object.keys(roles) as (keyof typeof roles)[]) {
    const id = outfit[`${key}Id`] ?? outfit[key]?.id;
    if (id === undefined) continue;
    const p = inventory.find(item => item.id === id);
    if (!p || !isAvailable(p) || used.has(id) || normalizeCategoryToRole(p.category,p.subCategory) !== roles[key])
      return failure(`Invalid or unavailable ${roles[key]} garment.`);
    used.add(id);
    assigned.add(roles[key]);
    verified.push(p);
  }
  const validBase = assigned.has("one_piece") ? !assigned.has("top") && !assigned.has("bottom") : assigned.has("top") && assigned.has("bottom");
  if (!validBase || (!assigned.has("footwear") && !outfit.isPartial)) return failure("Incomplete or conflicting outfit roles.");
  const formal = evaluateFormalityMatch(verified, occasion);
  return formal.isValid ? { isValid:true, errors:[], verifiedItems:verified } : failure(formal.reasoning);
}
