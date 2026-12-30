import { describeColor, hueDistance, type PaletteFamily } from "./colors";
import type { WardrobeItem } from "./db";
import type { OutfitWeather } from "./weather";
import { composition, visualDetail, visualEvidence, visualIdentity, weeklyVisualCost } from "./visual-styling";

export type OutfitOccasion =
  | "casual"
  | "college"
  | "work"
  | "smart_casual"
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
    occasionScore?: number;
    silhouetteScore?: number;
    preferenceScore?: number;
    textureScore?: number;
    patternPenalty?: number;
    patternScore?: number;
  };
  reasoning: string;
  isPartial?: boolean;
  missingCategory?: "footwear" | "bottoms" | "tops";
  missingReason?: "absent" | "in_laundry" | "incompatible";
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
  missingReason?: "absent" | "in_laundry" | "incompatible";
}

// Ignore malformed optional evidence from older local records.
const textField = (value: unknown) => typeof value === "string" ? value : "";
const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(entry => typeof entry === "string") : [];

export function normalizeCategoryToRole(category: string, subCategory?: string): GarmentRole | "unknown" {
  const cat = textField(category).toLowerCase().trim();
  const sub = textField(subCategory).toLowerCase().trim();

  const explicit: Record<string, GarmentRole> = {
    tops: "top", top: "top", bottoms: "bottom", bottom: "bottom", shoes: "footwear",
    footwear: "footwear", outerwear: "outerwear", accessories: "accessory", accessory: "accessory",
  };
  if (explicit[cat]) return explicit[cat];
  const traditional = cat + " " + sub;
  if (/\bnehru jackets?\b/.test(traditional)) return "outerwear";
  if (/\bdupattas?\b/.test(traditional)) return "accessory";
  if (/\b(juttis?|mojaris?|kolhapuris?)\b/.test(traditional)) return "footwear";
  if (/\b(churidars?|salwars?|dhoti)\b/.test(traditional)) return "bottom";
  if (/\b(kurtas?|kurtis?)\b/.test(traditional)) return "top";

  if (
    cat === "one-piece" ||
    cat === "one_piece" ||
    cat === "dress" ||
    cat === "dresses" ||
    cat === "jumpsuit" ||
    cat === "jumpsuits" ||
    /^(?:(?:mini|midi|maxi|wrap|summer|evening) )?dress(?:es)?$|\bjumpsuits?\b/.test(sub)
  ) {
    return "one_piece";
  }
  if (cat === "tops" || cat === "top" || /\b(?:shirts?|tee|tees|t-shirt|blouse|hoodie|sweater|polo)\b/.test(sub)) {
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

export type Activity = {
  footwear?: "any" | "closed" | "walking" | "athletic" | "waterproof";
  exposure?: "auto" | "indoor" | "outdoor";
};

type FormalityEvidence = {
  role: GarmentRole | "unknown";
  formality?: FormalityLevel;
  leisureOnly: boolean;
  text: string;
};

function garmentEvidence(item: WardrobeItem): FormalityEvidence {
  const role = normalizeCategoryToRole(item.category, item.subCategory);
  // Intake also copies occasion labels into tags. A presentation preference
  // alone is not evidence that a garment is tailored.
  const tags = textList(item.tags).filter(tag => tag.toLowerCase() !== "presentation / formal");
  const text = [textField(item.name), textField(item.subCategory), textField(item.style),
    textField(item.category), ...[item.material,item.texture,item.silhouette,item.fit,item.sleeves,item.length,item.waist,item.collar,item.neckline,item.layering,item.function].map(textField), ...tags].join(" ").toLowerCase().replace(/[-_]+/g, " ");
  const shoe = role === "footwear";
  const swim = /\b(swimwear|swimsuits?|swim(?:ming)? (?:trunks?|shorts?|suits?)|board ?shorts?|bikinis?|rash guards?)\b/.test(text);
  const leisureOnly = swim || (shoe && /\b(slides?|slippers?|flip ?flops?|thongs?|shower shoes?|pool shoes?|beach shoes?|grip socks?)\b/.test(text));
  const explicit = textField(item.formality).toLowerCase().trim().replace(/[ -]/g, "_");
  const classify = (): FormalityLevel | undefined => {
    // Specific functional evidence beats broad tags (e.g. gym shower slides).
    if (leisureOnly) return "casual";
    if (shoe && /\b(oxfords?|derby|derbies|dress shoes?|dress boots?)\b/.test(text)) return "formal";
    if (shoe && /\b(loafers?|chelsea boots?|juttis?|mojaris?)\b/.test(text)) return explicit === "formal" ? "formal" : "smart_casual";
    if (shoe && /\b(sandals?|boots?)\b/.test(text)) {
      if (explicit === "formal" || explicit === "smart_casual") return explicit;
      return /\b(sandals?|hiking|work boots?|rain boots?)\b/.test(text) ? "casual" : undefined;
    }
    if (shoe && /\b(lifestyle|fashion sneakers?|running inspired)\b/.test(text)) return "casual";
    if (/\b(dress shirts?|suit trousers|suit pants|tuxedos?|office shirts?|cigarette trousers)\b/.test(text)) return "formal";
    if (/\b(festive|wedding|ceremonial|bridal)\b/.test(text) &&
        /\b(kurtas?|kurtis?|anarkali|saree|sari|sherwani|salwar|dhoti)\b/.test(text)) {
      return explicit === "casual" ? "casual" : "formal";
    }
    if (/\b(running|training|workout|activewear|athletic|crossfit|gym|metcon|pump cover|linerless|weight ?lifting|lifting shoes?)\b/.test(text)) return "activewear";
    if (explicit === "activewear" || explicit === "casual" || explicit === "smart_casual" || explicit === "formal") return explicit;
    if (/\b(formal|business|tailored|tailoring|blazers?|suits?|dress shirts?|wool trousers|overcoats?|tuxedos?)\b/.test(text) &&
        !/\b(smart casual|business casual|casual shirts?)\b/.test(text)) return "formal";
    if (/\b(smart|editorial|luxury|knitwear|collar|linen|cashmere|polos?|chinos?|oxford shirts?)\b/.test(text)) return "smart_casual";
    if (/\b(casual|jeans|hoodies?|t shirts?|tees?|sneakers?|shorts?)\b/.test(text)) return "casual";
    if (/\bdenim\b/.test(text)) return "smart_casual";
    return undefined;
  };
  return { role, formality: classify(), leisureOnly, text };
}

export function getGarmentFormality(item: WardrobeItem) {
  return garmentEvidence(item).formality;
}

function satisfiesFootwear(piece: FormalityEvidence, required: Activity["footwear"]) {
  if (piece.role !== "footwear" || !required || required === "any") return true;
  const {text,leisureOnly,formality} = piece;
  if (leisureOnly) return false;
  if (required === "waterproof") return /\b(waterproof|rain boots?|wellies)\b/.test(text)
    && !/\b(non|not|no) waterproof\b/.test(text);
  if (/\b(open toe[d]?|open back|sandals?|mules?|kolhapuris?)\b/.test(text)) return false;
  if (required === "athletic") return formality === "activewear" &&
    /\b(running|training|workout|athletic|crossfit|metcon|weight ?lifting|lifting|gym shoes?|trainers?)\b/.test(text);
  if (required === "walking") return /\b(walking|hiking|trail|trekking|running|sneakers?|trainers?)\b/.test(text);
  return /\b(closed toe[d]?|closed footwear|closed shoes?|boots?|oxfords?|derby|derbies|loafers?|sneakers?|trainers?|low tops?|high tops?|juttis?|mojaris?|moccasins?|(?:running|walking|hiking|training|dress|lifting) shoes?)\b/.test(text);
}

function eligible(piece: FormalityEvidence, occasion: OutfitOccasion) {
  if (occasion === "gym") return piece.formality === "activewear";
  if (!["work","formal","smart_casual","dinner"].includes(occasion)) return true;
  if (piece.leisureOnly || piece.formality === "activewear") return false;
  return occasion !== "formal" || piece.formality !== "casual" ||
    piece.role === "outerwear" || piece.role === "accessory";
}

function matchesOccasion(item: WardrobeItem, occasion: OutfitOccasion) {
  return textList(item.occasions).some(label => {
    const match = label.trim().toLowerCase();
    return match === occasion.replace("_"," ") || match === occasion ||
      (occasion === "college" && ["college casual","lab day"].includes(match)) ||
      (occasion === "formal" && match === "presentation / formal") ||
      (occasion === "outing" && match === "fest / traditional");
  });
}

export type ColorFamily = PaletteFamily | "unknown" | "warm_accent" | "cool_accent";

export function mapColorToFamily(value?: string): ColorFamily {
  return describeColor(value)?.family ?? "unknown";
}

/**
 * Deterministic Color Harmony Calculation between garment color families (0 to 35 pts)
 */
export function evaluateColorHarmony(families: ColorFamily[]): { score: number; reasoning: string } {
  // Legacy family-only callers lack exact shades. Use representative picker swatches.
  const examples: Record<Exclude<ColorFamily,"unknown">,string> = {
    black:"Black", white:"White", grey:"Heather Grey", earth_beige:"Beige",
    navy_blue:"Navy", forest_green:"Forest Green", red:"Crimson", orange:"Rust",
    yellow:"Yellow", purple:"Lavender", pink:"Pastel Pink", warm_accent:"Crimson", cool_accent:"Cobalt",
  };
  const known = families.filter(f => f !== "unknown");
  const result = scorePalette(known.map(f => describeColor(examples[f])!), "everyday");
  return { ...result, reasoning: [known.join(", ").replaceAll("_"," "), result.reasoning].join(" ").trim() };
}

/**
 * Formality and Occasion Suitability (0 to 35 pts)
 */
export function evaluateFormalityMatch(
  pieces: WardrobeItem[],
  occasion: OutfitOccasion
): { score: number; isValid: boolean; reasoning: string } {
  return scoreFormality(pieces.map(garmentEvidence), occasion);
}

function scoreFormality(pieces: FormalityEvidence[], occasion: OutfitOccasion) {
  const levels = pieces.map(piece => piece.formality).filter(level => level !== undefined);
  const active = levels.includes("activewear");
  const invalid = (reasoning: string) => ({score: 0, isValid: false, reasoning});
  if (occasion === "gym") {
    return pieces.length > 0 && pieces.every(piece => piece.formality === "activewear")
      ? {score: 35, isValid: true, reasoning: "All selected pieces are classified as activewear."}
      : invalid("Gym slot strictly requires activewear.");
  }
  if (active && (levels.includes("formal") || ["work","formal","smart_casual","dinner"].includes(occasion))) {
    return invalid("Formality conflict: activewear conflicts with the occasion or tailored pieces.");
  }
  if (pieces.some(piece => !eligible(piece,occasion))) {
    return invalid("Formality conflict: a garment's function does not fit this occasion.");
  }
  if (occasion === "formal") {
    const base = pieces.filter(({role}) => role === "top" || role === "bottom" || role === "one_piece");
    if (!base.some(({formality}) => formality === "formal")) {
      return invalid("Formal outfits need a tailored base without explicitly casual pieces.");
    }
  }

  const dressiness = {activewear:0, casual:1, smart_casual:2, formal:3};
  const target = occasion === "formal" ? 3 : ["work","smart_casual","dinner"].includes(occasion) ? 2 : 1;
  const gap = levels.reduce((sum,level) => sum + Math.abs(dressiness[level] - target),0);
  return {
    score: levels.length ? Math.round(35 - 8 * gap / levels.length) : 29,
    isValid: true,
    reasoning: levels.length ? "Ranks recorded formality for this occasion." : "Formality is unrecorded for these pieces.",
  };
}

/**
 * Weather Suitability Evaluation (0 to 20 pts)
 */
export function evaluateWeatherSuitability(
  pieces: WardrobeItem[],
  weather: OutfitWeather | null,
  activity?: Activity
): { score: number; reasoning: string } {
  return scoreWeather(pieces.map(p => weatherFeatures(p)),weather,activity);
}

function weatherFeatures(item: WardrobeItem, role = normalizeCategoryToRole(item.category,item.subCategory),
  text = garmentEvidence(item).text) {
  const upper = role === "top" || role === "one_piece" || role === "outerwear";
  return {
    upper,
    lower: role === "bottom" || role === "one_piece",
    shortSleeves: upper && /\b(short sleeves?|short sleeved|sleeveless|strapless|tank)\b/.test(text),
    longSleeves: upper && /\blong sleeve[ds]?\b/.test(text),
    midLayer: upper && /\b(sweater|jumper|hoodie|cardigan|knitwear|chunky knit|merino|pullover|jacket|coat)\b/.test(text),
    outerwear: role === "outerwear",
    shorts: /\bshorts\b/.test(text),
    warm: /\b(overcoat|winter|heavyweight|heavy wool|thermal|fleece|puffer|insulated|warm sweater)\b/.test(text) || textList(item.season).includes("winter"),
    waterproof: role === "outerwear" && /\b(waterproof|water.resistant|raincoat)\b/.test(text)
      && !/\b(non|not|no)[ -](waterproof|water.resistant)\b/.test(text),
    rainFootwear: role === "footwear" && /\b(waterproof|water.resistant|rain boots?|wellies)\b/.test(text)
      && !/\b(non|not|no)[ -](waterproof|water.resistant)\b/.test(text),
    vulnerableFootwear: role === "footwear" && /\b(suede|canvas|sandals?|slides?|open.toe|flip.flops?)\b/.test(text),
    exposed: /\b(sleeveless|strapless|open.toe|sandals?)\b/.test(text),
    windproof: role === "outerwear" && /\b(windproof|windbreaker)\b/.test(text),
    breathable: /\b(linen|breathable|lightweight)\b/.test(text),
  };
}

function isWetWeather(weather: OutfitWeather) {
  return weather.category === "rain" || weather.category === "thunderstorm" ||
    ("date" in weather ? (weather.rainfall ?? 0) > 0 || (weather.precipitationProbability ?? 0) >= 60 :
      weather.precipitation > 0);
}

function temperatures(weather: OutfitWeather) {
  return "date" in weather ? {low:weather.minTemperature,high:weather.maxTemperature} :
    {low:weather.temperature,high:weather.temperature};
}

function scoreWeather(pieces: ReturnType<typeof weatherFeatures>[], weather: OutfitWeather | null, activity?: Activity) {
  if (activity?.exposure === "indoor") return {score:15,reasoning:"Indoor activity selected. Outdoor conditions are excluded."};
  if (!weather) {
    return {
      score: 15,
      reasoning: "Weather suitability is unverified without a forecast.",
    };
  }

  const {low,high} = temperatures(weather);
  const isRaining = isWetWeather(weather);
  let score = 15;
  const notes: string[] = [];

  const hasOuterwear = pieces.some(p => p.outerwear);
  const hasShorts = pieces.some(p => p.shorts);
  const hasHeavyLayer = pieces.some(p => p.warm);
  const waterproof = pieces.some(p => p.waterproof);
  const breathable = pieces.some(p => p.breathable);

  // Hot weather (> 25°C)
  if (high > 25) {
    if (hasHeavyLayer) {
      score -= 10;
      notes.push(`Recorded cold-weather pieces are less suitable in heat (${high}°C).`);
    } else {
      score += breathable ? 3 : 1;
      notes.push(breathable ? `Lightweight & breathable clothing is preferable at ${high}°C.` : `No cold-weather pieces identified at ${high}°C.`);
    }
  }
  if (low < 16) {
    // Cold weather (< 16°C)
    if (hasShorts) {
      score -= 10;
      notes.push(`Shorts discouraged in cool weather (${low}°C).`);
    }
    const warmUpper = pieces.some(p => p.upper && p.warm && !p.shortSleeves);
    const mid = pieces.some(p => p.midLayer && !p.shortSleeves);
    const exposed = !hasOuterwear && pieces.some(p => p.shortSleeves);
    const severe = low < 5 || (low < 10 && activity?.exposure === "outdoor");
    if (warmUpper || mid || hasOuterwear) {
      score += warmUpper ? 4 : mid ? 3 : 1;
      if (low < 10 && hasOuterwear && mid && !warmUpper) score += 1;
      if (severe && !hasOuterwear) score -= 2;
      notes.push(`Upper-body coverage considered for ${low}°C. Check warmth${severe && !hasOuterwear ? " and consider an outer layer" : ""}.`);
    } else {
      score -= exposed ? 5 : pieces.some(p=>p.longSleeves) ? 0 : 1;
      notes.push(`Upper-body warmth is unverified at ${low}°C. Consider another layer.`);
    }
    if (pieces.some(p=>p.lower && p.warm && !p.shorts)) score += 1;
  }
  if (low >= 16 && high <= 25) notes.push("Temperate conditions.");

  if (isRaining) {
    if (pieces.some(p => p.rainFootwear)) {
      score += 3;
      notes.push("Footwear has recorded rain protection.");
    } else if (pieces.some(p => p.vulnerableFootwear)) {
      score -= 7;
      notes.push("The selected footwear may be unsuitable in wet conditions.");
    }
    if (waterproof) {
      score += 5;
      notes.push("Recorded rain protection on the outer layer.");
    } else if (hasOuterwear) {
      score += 1;
      notes.push("Includes outerwear for rain; check its water resistance.");
    } else {
      notes.push("Rainy weather detected; consider carrying an umbrella or water-resistant layer.");
    }
  }

  if ((weather.windSpeed ?? 0) >= 30) {
    if (pieces.some(p => p.windproof)) {
      score += 3;
      notes.push("A recorded wind-resistant layer offers coverage.");
    } else if (pieces.some(p => p.exposed)) {
      score -= 4;
      notes.push("Exposed pieces offer less coverage in strong wind.");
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
  if (colors.length < 2) return { score: 0, reasoning: "Too few recorded colors for a palette comparison." };
  const accents = colors.filter(c => !c.neutral && c.hue !== null);
  const anchored = accents.length < colors.length;
  const contrast = Math.max(...colors.map(c => c.lightness)) - Math.min(...colors.map(c => c.lightness));
  const hues = accents.map(c => c.hue!);
  const angles = hues.flatMap((a,i) => hues.slice(i+1).map(b => hueDistance(a,b)!));
  const span = Math.max(0,...angles);
  // Both arms must flank the same opposite hue. Reject stray fourth hues.
  const split = hues.length >= 3 && hues.some(center => {
    const offsets = hues.map(h => (h-center+360)%360).filter(d => d >= 18 && d <= 342);
    return offsets.every(d => (d >= 135 && d <= 165) || (d >= 195 && d <= 225))
      && offsets.some(d => d < 180) && offsets.some(d => d > 180);
  });
  const opposed = span >= 135 && angles.every(d => d <= 45 || d >= 135);
  const mixed = span >= 60 && !split && !opposed;
  const relationship = !accents.length ? "neutral palette" : accents.length === 1 ? "neutral balance with one accent"
    : span < 18 ? "monochromatic hues" : span < 60 ? "analogous hues" : split ? "split-complementary contrast"
    : mixed ? "mixed hues" : span >= 158 ? "complementary contrast" : "near-complementary contrast";
  const tendencies = new Set(colors.map(c => c.tendency));
  const temperature = tendencies.has("warm") && tendencies.has("cool");
  const vivid = accents.filter(c => c.chroma >= 0.13);
  const muted = colors.some(c => c.chroma < 0.08);
  const creative = mode === "creative";
  // 14 hue coherence + 9 value separation + 8 chroma balance + 4 temperature.
  const harmony = mixed ? (anchored ? 6 : 2) : opposed || split ? (creative ? 14 : anchored ? 10 : 7)
    : creative ? (span >= 18 ? 10 : 6) : 14;
  const value = Math.min(9, Math.round(contrast * 16));
  const saturation = !vivid.length ? (creative ? 4 : 8) : muted ? 8 : creative ? 5 : 3;
  const crowding = span >= 60 ? Math.max(0, vivid.length - 2) * (creative ? 2 : 4) : 0;
  const warmth = temperature === creative ? 4 : 2;
  return {
    score: Math.max(0, harmony + value + saturation + warmth - crowding),
    reasoning: "The recorded colors give " + relationship + " with " +
      (contrast > 0.4 ? "strong" : contrast < 0.05 ? "minimal" : "moderate") + " light–dark contrast." +
      (temperature ? " Warm and cool tones meet." : "") +
      (vivid.length && muted ? " Muted tones balance vivid accents." : ""),
  };
}

function garmentColors(item: WardrobeItem) {
  const primary = describeColor(item.color);
  const secondary = describeColor(item.secondaryColor);
  return [primary, secondary?.hex === primary?.hex ? null : secondary].filter(c => c != null);
}

function isAvailable(item: WardrobeItem) {
  return Number.isSafeInteger(item.id) && item.id! > 0 && item.laundryStatus !== "in_wash"
    && !(item as WardrobeItem & { inLaundry?: boolean }).inLaundry;
}

type OutfitOptions = {
  activity?: Activity;
  inventory: WardrobeItem[];
  occasion?: OutfitOccasion;
  weather?: OutfitWeather | null;
  anchorItemId?: number;
  requiredItemIds?: number[];
  allowedRoles?: GarmentRole[];
  preferAlternativeStructures?: boolean;
  mode?: RecommendationMode;
  previousOutfits?: number[][];
  avoidRepeatCore?: boolean;
  compareWeeklyLooks?: boolean;
  replaceOutfit?: number[];
  sample?: number; // Optional [0, 1) draw from comparable, highly ranked cores.
};

export function generateDeterministicOutfit(options: OutfitOptions): OutfitRecommendationResult {
  const { inventory, occasion = "casual", activity, mode = "everyday", previousOutfits = [] } = options;
  const weather = activity?.exposure === "indoor" ? null : options.weather ?? null;
  const fail = (reasonCode: OutfitRecommendationResult["reasonCode"], error: string) => ({ success: false, reasonCode, error });
  if (occasion === "rest") return fail("NO_VALID_COMBINATIONS", "Choose an occasion to plan an outfit for this rest day.");
  if (!inventory.length) return fail("EMPTY_INVENTORY", "Your wardrobe is empty.");
  const unique = new Map<number | undefined, WardrobeItem>();
  for (const piece of inventory) if (!unique.has(piece.id)) unique.set(piece.id,piece);
  const clean = [...unique.values()].filter(isAvailable);
  if (!clean.length) return fail("INSUFFICIENT_CLEAN_ITEMS", "No clean wardrobe pieces available.");
  const evidence = new Map(clean.map(item => [item.id, garmentEvidence(item)]));
  const roleOf = (item: WardrobeItem) => evidence.get(item.id)?.role ?? normalizeCategoryToRole(item.category, item.subCategory);
  const required = new Set(options.requiredItemIds);
  if (options.anchorItemId !== undefined) required.add(options.anchorItemId);
  const locked = new Map<GarmentRole, WardrobeItem>();
  for (const id of required) {
    const item = clean.find(piece => piece.id === id);
    const role = item ? roleOf(item) : "unknown";
    if (!item || role === "unknown" || locked.has(role) || (options.allowedRoles && !options.allowedRoles.includes(role))) return fail("NO_VALID_COMBINATIONS", "A required piece is unavailable or conflicts with another locked role.");
    locked.set(role, item);
  }
  const counts = new Map<number, number>();
  const signature = (ids: number[]) => [...ids].sort((a,b) => a-b).join(",");
  const seen = new Set(previousOutfits.map(signature));
  const replaced = options.replaceOutfit?.length ? signature(options.replaceOutfit) : undefined;
  for (const id of previousOutfits.flat()) counts.set(id, (counts.get(id) ?? 0) + 1);
  const useCount = (p: WardrobeItem) => counts.get(p.id!) ?? 0;
  const pools = new Map<GarmentRole, WardrobeItem[]>();
  const priority = new Map<number, { fit: number; climate: number; tagged: boolean; key?: string }>();
  const tailored = ["work","formal","smart_casual","dinner"].includes(occasion);
  const forecast = weather && temperatures(weather);
  const wet = weather && isWetWeather(weather);
  const windy = weather && (weather.windSpeed ?? 0) >= 30;
  for (const p of clean) {
    const info = evidence.get(p.id)!;
    const {role,formality,text} = info;
    if (role === "unknown" || !eligible(info,occasion) || !satisfiesFootwear(info,activity?.footwear)) continue;
    if (options.allowedRoles && !options.allowedRoles.includes(role)) continue;
    if (locked.has(role) && locked.get(role)?.id !== p.id) continue;
    const list = pools.get(role) ?? [];
    list.push(p);
    pools.set(role, list);
    // Rank evidence before truncating, including temperature for base pieces.
    const target = occasion === "formal" ? "formal" : tailored ? "smart_casual" : "casual";
    const fit = !tailored ? 0 : formality === target ? 2 : !formality ? 0 :
      formality === "casual" ? -1 : 1;
    let climate = 0;
    if (forecast) {
      const f = weatherFeatures(p,role,text);
      if (forecast.high > 25) climate += f.warm ? -10 : f.breathable ? 2 : 0;
      if (forecast.low < 16) climate += f.shorts ? -10 : f.shortSleeves ? -3 : f.warm ? 5 : f.midLayer ? 3 : f.longSleeves ? 1 : 0;
      if (wet) climate += f.waterproof ? 5 : f.rainFootwear ? 3 : f.vulnerableFootwear ? -7 : 0;
      if (windy) climate += f.windproof ? 3 : f.exposed ? -4 : 0;
    }
    priority.set(p.id!,{fit,climate,tagged:matchesOccasion(p,occasion)});
  }
  // Only resolve metadata ties for equal names. IDs distinguish otherwise identical copies.
  const detailKey = (p: WardrobeItem) => priority.get(p.id!)!.key ??= JSON.stringify([
    p.category,p.subCategory,p.color,p.secondaryColor,p.pattern,p.style,p.brand,p.formality,
    textList(p.tags),textList(p.season),textList(p.occasions),
  ]);
  const compare = (a: string,b: string) => a < b ? -1 : a > b ? 1 : 0;
  const visuals = new Map<number,ReturnType<typeof visualEvidence>>();
  const visualFor = (item: WardrobeItem) => {
    const cached = visuals.get(item.id!);
    if (cached) return cached;
    const {role,text} = evidence.get(item.id)!;
    const value = visualEvidence(item,role,text);
    visuals.set(item.id!,value);
    return value;
  };
  for (const [role, list] of pools) {
    list.sort((a,b) => {
      const x = priority.get(a.id!)!, y = priority.get(b.id!)!;
      return y.fit-x.fit || y.climate-x.climate || Number(y.tagged)-Number(x.tagged) ||
        useCount(a)-useCount(b) || Number(b.favorite)-Number(a.favorite) ||
        compare(textField(a.name),textField(b.name)) || compare(detailKey(a),detailKey(b)) || a.id!-b.id!;
    });
    if (list.length <= 8) continue;
    const shortlist = new Set(list.slice(0,3));
    const colors = new Set([...shortlist].map(p => p.color));
    for (const item of list) {
      if (!colors.has(item.color)) shortlist.add(item);
      colors.add(item.color);
      if (shortlist.size === 8) break;
    }
    // In a monochrome wardrobe, fill remaining places with different cuts
    // and surfaces before filling from interchangeable copies.
    if (options.compareWeeklyLooks && shortlist.size < 8) {
      const details = new Set([...shortlist].map(p => visualDetail(visualFor(p))));
      for (const item of list) {
        const detail = visualDetail(visualFor(item));
        if (!details.has(detail)) shortlist.add(item);
        details.add(detail);
        if (shortlist.size === 8) break;
      }
    }
    for (const item of list) {
      if (shortlist.size === 8) break;
      shortlist.add(item);
    }
    pools.set(role, [...shortlist]);
  }
  const pool = (role: GarmentRole) => pools.get(role) ?? [];
  const hasBase = pool("one_piece").length || (pool("top").length && pool("bottom").length);
  if (!hasBase) return fail(occasion === "gym" ? "NO_ACTIVEWEAR_FOR_GYM" : "MISSING_TOPS_OR_BOTTOMS", "Insufficient wardrobe pieces. Add a compatible top and bottom, or a one-piece garment.");
  const shoes = pool("footwear");
  if (!shoes.length && locked.has("footwear")) return fail("NO_VALID_COMBINATIONS","The locked footwear conflicts with this activity. Change the requirement or unlock the shoes.");
  if (occasion === "gym" && !shoes.length) return fail("NO_ACTIVEWEAR_FOR_GYM", "Add clean activewear footwear for training.");
  const recordedShoes = inventory.filter(item => roleOf(item) === "footwear");
  const shoesInLaundry = recordedShoes.length > 0 && recordedShoes.every(item =>
    item.laundryStatus === "in_wash" || (item as WardrobeItem & {inLaundry?: boolean}).inLaundry);
  const missingReason = shoesInLaundry ? "in_laundry" : recordedShoes.length ? "incompatible" : "absent";
  const missingExplanation = activity?.footwear && activity.footwear !== "any"
    ? "No compatible clean footwear with confirmed " + activity.footwear + " suitability."
    : shoesInLaundry ? "All recorded footwear is in laundry."
    : recordedShoes.length ? "No clean footwear matches the selected constraints." : "No footwear is recorded in your wardrobe.";
  const paletteCache = new Map<string, ReturnType<typeof scorePalette>>();
  const cache = new Map([...pools.values()].flat().map(p => [p.id, garmentColors(p)]));
  const features = new Map([...pools.values()].flat().map(item => {
    const { role, text } = evidence.get(item.id)!;
    return [item.id, {
      visual: visualFor(item),
      weather: weatherFeatures(item,role,text),
      occasionMatch: priority.get(item.id!)!.tagged,
    }];
  }));
  const identities = new Map<number,ReturnType<typeof visualIdentity>>();
  const identity = (id: number) => {
    const cached = identities.get(id);
    if (cached) return cached;
    const item = unique.get(id)!;
    const value = visualIdentity(visualFor(item),item);
    identities.set(id,value);
    return value;
  };
  const visualHistory = options.compareWeeklyLooks
    ? [...previousOutfits,options.replaceOutfit ?? []].filter(ids => ids.length && ids.every(id => evidence.has(id))).map(ids => ids.map(identity))
    : [];
  // Where multiple roles can supply competing focal prints, keep the
  // maximum repeat cost below even the Creative two-print penalty (5).
  const competingPrints = (seen.size || replaced) && [...pools.values()].filter(list =>
    list.some(item => visualFor(item).print?.weight === 3)).length > 1;
  let best: CuratedOutfit | undefined;
  let highest = -Infinity;
  const choices: { key:string; rank:number; outfit:CuratedOutfit }[] = [];
  const finalists: {base: WardrobeItem[]; shoe?: WardrobeItem; rank: number}[] = [];
  const consider = (base: WardrobeItem[], shoe: WardrobeItem | undefined, layer?: WardrobeItem, accent?: WardrobeItem) => {
    const outer = locked.has("outerwear") ? pool("outerwear")[0] : layer;
    const accessory = locked.has("accessory") ? pool("accessory")[0] : accent;
    const items = [...base, ...(shoe ? [shoe] : []), ...(outer ? [outer] : []), ...(accessory ? [accessory] : [])];
    const ids = items.map(p => p.id!);
    if (new Set(ids).size !== ids.length || [...required].some(id => !ids.includes(id))) return;
    const profile = items.map(p => evidence.get(p.id)!);
    const formality = scoreFormality(profile,occasion);
    if (!formality.isValid) return;
    const colors = items.flatMap(p => cache.get(p.id) ?? []);
    const paletteKey = colors.map(c => c.hex).sort().join(",");
    let color = paletteCache.get(paletteKey);
    if (!color) {
      color = scorePalette(colors,mode);
      paletteCache.set(paletteKey,color);
    }
    const known = items.map(p => features.get(p.id)!);
    const conditions = scoreWeather(known.map(f => f.weather),weather,activity);
    const visual = composition(known.map(f => f.visual),mode);
    const {patternPenalty,patternScore,silhouetteScore,textureScore} = visual;
    const occasionScore = Math.min(4, known.filter(f => f.occasionMatch).length * 2);
    const preferenceScore = Math.min(3, items.filter(p => p.favorite).length);
    const bonusScore = Math.min(10, occasionScore + silhouetteScore + preferenceScore + textureScore + patternScore);
    const score = Math.max(0,color.score + formality.score + conditions.score + bonusScore - patternPenalty);
    const repetitionIds = options.avoidRepeatCore ? [...base, ...(shoe ? [shoe] : [])].map(p => p.id!) : ids;
    const key = signature(repetitionIds);
    // Missing colour evidence is neutral for ranking and stays unscored in the breakdown.
    // Compare coherent cores first. Styling and novelty can break ties within
    // a weather tier, but cannot buy back an unsuitable shoe or base.
    const core = profile.slice(0,base.length + Number(!!shoe));
    const tailoredBase = core.some(p => p.role !== "footwear" && p.formality === "formal");
    const mismatch = (tailoredBase && core.some(p => p.leisureOnly)) ||
      (tailored && core.some(p => p.formality === "casual")) ||
      (core.some(p => p.leisureOnly) && core.some(p => p.formality === "smart_casual"));
    const shoeLevel = shoe && evidence.get(shoe.id)?.formality;
    const uncertainShoe = tailored && shoe && !shoeLevel;
    // One tier exceeds the full 0–100 styling range and bounded history costs.
    const tier = (mismatch ? -2 : uncertainShoe ? -1 : 0) * 20 + conditions.score;
    // A day explicitly being regenerated counts as used too. Otherwise a
    // familiar base can cost the last unused core more than keeping the day.
    const noveltyCost = seen.has(key) || (options.compareWeeklyLooks && key === replaced) ? 12 : key === replaced ? 10 :
      visualHistory.length ? weeklyVisualCost(repetitionIds.map(identity),visualHistory) : 0;
    const reuseCost = Math.min(3, 3 * items.reduce((sum,p) => sum + useCount(p),0) / items.length);
    const rank = tier * 150 + score + (colors.length < 2 ? 24 : 0)
      - (noveltyCost + reuseCost) * (competingPrints ? 0.2 : 1)
      + (base.length === 1 && options.preferAlternativeStructures ? 2 : 0);
    if (!layer && !accent) {
      const index = finalists.findIndex(candidate => rank > candidate.rank);
      if (index >= 0 || finalists.length < 6) {
        finalists.splice(index < 0 ? finalists.length : index,0,{base,shoe,rank});
        if (finalists.length > 6) finalists.pop();
      }
    }
    const coreKey = options.sample === undefined ? "" : signature([...base,...(shoe ? [shoe] : [])].map(p => p.id!));
    const existing = choices.find(choice => choice.key === coreKey);
    const keepChoice = options.sample !== undefined && (existing ? rank > existing.rank : choices.length < 6 || rank > choices[choices.length-1].rank);
    if (rank <= highest && !keepChoice) return rank;
    const pieces = items.map(item => ({role:roleOf(item) as GarmentRole,item}));
    const onePiece = base.length === 1 ? base[0] : undefined;
    const outerwear = pieces.find(p => p.role === "outerwear")?.item;
    const candidate: CuratedOutfit = {
      pieces, top: onePiece ? undefined : base[0], bottom: onePiece ? undefined : base[1],
      onePiece, footwear: shoe, outerwear, accessory: pieces.find(p => p.role === "accessory")?.item,
      occasion, structure: onePiece ? "one_piece" : !shoe ? "partial_top_bottom" : outerwear ? "layered" : "standard",
      harmonyScore: score / 10, harmonyPercentage: score,
      breakdown: { colorScore: color.score, formalityScore: formality.score, weatherScore: conditions.score, bonusScore, occasionScore, silhouetteScore, preferenceScore, textureScore, patternPenalty, patternScore },
      reasoning: [color.reasoning,formality.reasoning,conditions.reasoning,visual.fitNote,visual.patternNote,
        visual.textureNote,occasionScore && "Includes pieces tagged for this occasion.",!shoe && missingExplanation].filter(Boolean).join(" "),
      isPartial: !shoe, missingCategory: !shoe ? "footwear" : undefined,
      missingReason: !shoe ? missingReason : undefined, missingExplanation: !shoe ? missingExplanation : undefined,
    };
    if (rank > highest) {
      highest = rank;
      best = candidate;
    }
    if (keepChoice) {
      if (existing) choices.splice(choices.indexOf(existing),1);
      choices.push({key:coreKey,rank,outfit:candidate});
      choices.sort((a,b) => b.rank-a.rank);
      if (choices.length > 6) choices.pop();
    }
    return rank;
  };
  const bases = [
    ...pool("one_piece").map(dress => [dress]),
    ...pool("top").flatMap(top => pool("bottom").map(bottom => [top,bottom])),
  ];
  for (const base of bases) {
    if (occasion === "formal" && !scoreFormality(base.map(item => evidence.get(item.id)!),occasion).isValid) continue;
    for (const shoe of shoes) consider(base,shoe);
  }
  if (!best && occasion !== "gym" && !locked.has("footwear")) {
    for (const base of bases) consider(base,undefined);
  }
  const wantsLayer = mode === "creative" || Boolean(weather && (temperatures(weather).low < 16 || isWetWeather(weather) || (weather.windSpeed ?? 0) >= 30));
  // Add compatible optional pieces to a bounded set of cores.
  for (const {base,shoe,rank} of finalists) {
    let selectedLayer: WardrobeItem | undefined;
    let layeredRank = rank;
    if (wantsLayer && !locked.has("outerwear")) {
      for (const layer of pool("outerwear")) {
        const candidateRank = consider(base,shoe,layer);
        if (candidateRank !== undefined && candidateRank > layeredRank) {
          selectedLayer = layer;
          layeredRank = candidateRank;
        }
      }
    }
    if (mode === "creative" && !locked.has("accessory")) {
      for (const accent of pool("accessory")) {
        consider(base,shoe,undefined,accent);
        if (selectedLayer) consider(base,shoe,selectedLayer,accent);
      }
    }
  }
  const comparable = choices.filter(choice => choice.rank >= highest - 6);
  const sample = options.sample ?? 0;
  const index = Math.min(comparable.length-1,Math.max(0,Math.floor(sample * comparable.length)));
  const outfit = comparable[index]?.outfit ?? (best as CuratedOutfit | undefined);
  if (!outfit) return fail("NO_VALID_COMBINATIONS", "No compatible outfit satisfies the selected constraints.");
  const validation = validateOutfitAgainstInventory(outfit, inventory, occasion,activity);
  if (!validation.isValid) return fail("NO_VALID_COMBINATIONS", validation.error ?? "Invalid outfit.");
  return { success: true, outfit, isPartial: outfit.isPartial, reasonCode: outfit.isPartial ? "PARTIAL_OUTFIT" : undefined,
    missingCategory: outfit.missingCategory, missingReason: outfit.missingReason };
}

type ValidationInput = Partial<Pick<CuratedOutfit,"top"|"bottom"|"footwear"|"onePiece"|"outerwear"|"accessory"|"isPartial">>
  & Partial<Record<"topId"|"bottomId"|"footwearId"|"onePieceId"|"outerwearId"|"accessoryId", number>>;

export function validateOutfitAgainstInventory(outfit: ValidationInput, inventory: WardrobeItem[], occasion: OutfitOccasion = "casual", activity?: Activity):
  { isValid: boolean; error?: string; errors: string[]; verifiedItems?: WardrobeItem[] } {
  const roles = { top:"top", bottom:"bottom", footwear:"footwear", onePiece:"one_piece", outerwear:"outerwear", accessory:"accessory" } as const;
  const verified: WardrobeItem[] = [];
  const used = new Set<number>();
  const assigned = new Set<GarmentRole>();
  const failure = (error: string) => ({ isValid:false, error, errors:[error] });
  for (const key of Object.keys(roles) as (keyof typeof roles)[]) {
    const roleId = outfit[`${key}Id`];
    const embedded = outfit[key];
    if (embedded && (embedded.id === undefined || (roleId !== undefined && roleId !== embedded.id))) {
      return failure("Conflicting " + roles[key] + " garment IDs.");
    }
    const id = roleId ?? embedded?.id;
    if (id === undefined) continue;
    const p = inventory.find(item => item.id === id);
    if (!p || !isAvailable(p) || used.has(id) || normalizeCategoryToRole(p.category,p.subCategory) !== roles[key])
      return failure(`Invalid or unavailable ${roles[key]} garment.`);
    if (key === "footwear" && !satisfiesFootwear(garmentEvidence(p),activity?.footwear)) return failure("Footwear does not meet the activity requirement.");
    used.add(id);
    assigned.add(roles[key]);
    verified.push(p);
  }
  const validBase = assigned.has("one_piece") ? !assigned.has("top") && !assigned.has("bottom") : assigned.has("top") && assigned.has("bottom");
  if (!validBase || (!assigned.has("footwear") && (outfit.isPartial !== true || occasion === "gym")) ||
      (assigned.has("footwear") && outfit.isPartial === true)) return failure("Incomplete or conflicting outfit roles.");
  const formal = evaluateFormalityMatch(verified, occasion);
  return formal.isValid ? { isValid:true, errors:[], verifiedItems:verified } : failure(formal.reasoning);
}
