import type { WardrobeItem } from "./db";
import type { GarmentRole, RecommendationMode } from "./outfit-engine";
import { describeColor } from "./colors";

// Read only explicit descriptions. A large motif need not be dense, and a
// material name alone says nothing about surface weight or garment volume.
function describePrint(value: string, text: string) {
  if (/^(solid|plain|none|no print)$/.test(value)) return undefined;
  const recorded = value && !/^(unknown|unspecified|n\/a)$/.test(value);
  const source = recorded ? value : text;
  const kind = /\b(pin)?stripes?\b|\bstriped\b/.test(source) ? "stripe"
    : /\b(checks?|checked|checkered|plaid|tartan|gingham)\b/.test(source) ? "check"
    : /\b(florals?|flowers?)\b/.test(source) ? "floral"
    : /\b(geometric|polka dots?|dots?)\b/.test(source) ? "geometric"
    : /\bgraphics?\b/.test(source) ? "graphic"
    : /\b(prints?|printed|patterned|paisley|leopard|abstract)\b/.test(source) ? "other" : undefined;
  if (!kind) return undefined;
  // Restrict scale adjectives to the pattern field or an adjacent motif.
  const motif = text.match(/\b(?:(?:fine|micro|small|medium|large|wide|broad|bold|subtle|dense|high contrast|low contrast) )*(?:pinstripes?|stripes?|striped|checks?|checked|plaid|floral|graphic|geometric|print)\b/)?.[0] ?? "";
  const detail = recorded ? value : motif;
  const scale = /\b(micro|tiny|fine|small|narrow|pinstripes?)\b/.test(detail) ? "small"
    : /\b(large|oversized|broad|wide|giant)\b/.test(detail) ? "large"
    : /\b(medium|mid scale)\b/.test(detail) ? "medium" : undefined;
  const dense = /\b(dense|busy|all over|packed)\b/.test(detail);
  const quiet = /\b(subtle|low contrast|tonal|muted|faint|sparse)\b/.test(detail);
  const strong = /\b(high contrast|bold|dominant|loud)\b/.test(detail);
  const weight = quiet && !strong ? 1 : strong || dense || scale === "large" || kind === "graphic"
    ? 3 : scale === "small" ? 1 : 2;
  return { kind, scale, weight, dense };
}

export function visualEvidence(item: WardrobeItem, role: GarmentRole | "unknown", text: string) {
  const pattern = typeof item.pattern === "string" ? item.pattern.toLowerCase().trim().replace(/[-_]+/g," ") : "";
  const print = describePrint(pattern ? [item.patternScale,item.density,item.contrast,item.dominance,pattern].filter(Boolean).join(" ").toLowerCase() : "",text);
  const shape = text.match(/\b(oversized(?! (?:checks?|plaid|prints?|graphic|floral|stripes?)\b)|boxy|wide leg|relaxed|baggy|slim|fitted|skinny|tapered|straight|regular fit)\b/)?.[0];
  const cut = !shape ? undefined : ["straight","regular fit"].includes(shape) ? "straight"
    : ["slim","fitted","skinny","tapered"].includes(shape) ? "slim" : "loose";
  const cropped = /\b(crop|cropped)\b/.test(text);
  const highRise = /\bhigh (rise|waist|waisted)\b/.test(text);
  const material = text.match(/\b(linen|cotton|denim|leather|suede|wool|silk)\b/)?.[0];
  const knit = /\b(knit|knitwear|knitted)\b/.test(text);
  const tailored = /\b(tailored|suit|blazer|tailoring)\b/.test(text);
  const heavy = /\b(chunky|bulky|thick knit|heavy rib|heavyweight|shaggy)\b/.test(text);
  const surface = text.match(/\b(cable knit|ribbed|corduroy|velvet|quilted|boucle|smooth|brushed)\b/)?.[0];
  const textured = heavy || (!!surface && surface !== "smooth");
  return { role, print, cut, shape, cropped, highRise, material, knit, tailored, heavy, surface, textured };
}

type Visual = ReturnType<typeof visualEvidence>;

export function composition(pieces: Visual[], mode: RecommendationMode) {
  const creative = mode === "creative";
  let prints = 0, dominant = 0, heavy = 0, textured = 0;
  let first: Visual["print"], second: Visual["print"], layer: Visual | undefined;
  let materialPair = false;
  for (const piece of pieces) {
    if (piece.print) {
      if (!prints) first = piece.print;
      else if (prints === 1) second = piece.print;
      prints++;
      if (piece.print.weight === 3) dominant++;
    }
    if (piece.role === "outerwear") layer = piece;
    if (piece.heavy) heavy++;
    if (piece.textured) textured++;
    if (!materialPair && piece.material) {
      for (const other of pieces) {
        if (piece === other) continue;
        materialPair = (piece.material === "linen" && other.material === "cotton") ||
          (piece.material === "denim" && other.knit) || (piece.material === "leather" && other.tailored) ||
          (piece.material === "suede" && (other.material === "denim" || other.material === "cotton"));
        if (materialPair) break;
      }
    }
  }
  const controlled = prints === 2 && first?.scale && second?.scale && first.scale !== second.scale &&
    Math.min(first.weight,second.weight) === 1 && dominant <= 1;
  const crowded = dominant > 1 || prints > 2;
  // Every extra focal point consumes attention. Never ban a mix.
  const patternPenalty = crowded ? Math.min(12, (creative ? 5 : 7) + 3 * (prints - 2) + Math.max(0,dominant-2))
    : prints < 2 ? 0 : controlled ? (creative ? 0 : 1) : creative ? 2 : 4;
  const patternScore = !creative ? 0 : controlled ? 3 : prints === 1 && dominant === 1 ? 1 : 0;
  const textureScore = heavy > 1 ? -3 : (materialPair ? 2 : 0) +
    (creative && textured === 1 && !crowded ? 2 : 0);
  const top = pieces[0], bottom = pieces[1]?.role === "bottom" ? pieces[1] : undefined;
  const opposite = (top.cut === "loose" && bottom?.cut === "slim") ||
    (top.cut === "slim" && bottom?.cut === "loose");
  const cropped = top.cropped && bottom?.highRise;
  const roomy = top.cut === "loose" && bottom?.cut === "loose";
  const tightLayer = layer?.cut === "slim" && (top.cut === "loose" || top.heavy);
  const silhouetteScore = (cropped || opposite ? (creative ? 4 : 3)
    : top.cut === "loose" && bottom?.cut === "straight" ? 3
    : roomy && creative && !crowded ? 2 : 0) + (tightLayer ? -3 : 0);
  return {
    patternPenalty, patternScore, textureScore, silhouetteScore, crowded,
    patternNote: crowded ? "Several prints compete for attention." : controlled
      ? "Different print scales let the quieter motif support the other." : dominant === 1 && prints === 1
        ? "One strong print gives the look a focal point." : undefined,
    textureNote: heavy > 1 ? "Several bulky surfaces add visual weight." :
      materialPair ? "The recorded materials and finishes complement each other." :
      textureScore > 0 ? "One textured surface adds interest." : undefined,
    fitNote: tightLayer ? "Check the close-fitting layer over the fuller base." :
      cropped ? "The cropped top meets a high rise." : opposite ? "A fitted piece balances the relaxed cut." :
      silhouetteScore > 0 ? roomy ? "Relaxed proportions carry through both pieces." :
        "A straight lower half balances the roomy top." : undefined,
  };
}

// A weekly look is compared by role. Changing a shoe alone is a smaller
// change than switching the base, even when both shoes have different IDs.
export function visualDetail(piece: Visual) {
  const p = piece.print;
  return [piece.role,p?.kind,p?.scale,p?.weight,p?.dense,piece.shape,piece.cropped,piece.highRise,
    piece.material,piece.surface,piece.heavy,piece.knit,piece.tailored].join("|");
}

export function visualIdentity(piece: Visual, item: WardrobeItem) {
  return {
    role: piece.role,
    detail: visualDetail(piece),
    primary: describeColor(item.color), secondary: describeColor(item.secondaryColor),
  };
}

type Identity = ReturnType<typeof visualIdentity>;
function closeColor(a: Identity["primary"], b: Identity["primary"]) {
  if (!a || !b) return false;
  return (a.lightness-b.lightness)**2 + (a.a-b.a)**2 + (a.b-b.b)**2 < 0.05**2;
}

function similar(a: Identity, b: Identity) {
  return a.detail === b.detail && closeColor(a.primary,b.primary) &&
    ((!a.secondary && !b.secondary) || closeColor(a.secondary,b.secondary));
}

export function weeklyVisualCost(core: Identity[], history: Identity[][]) {
  let cost = 0;
  for (const prior of history) {
    if (prior.length !== core.length || !core.length) continue;
    let i = 0;
    while (i < core.length && similar(core[i],prior[i])) i++;
    if (i === core.length) return 5;
    if (i === core.length-1 && core[i].role === "footwear") cost = 2;
  }
  return cost;
}
