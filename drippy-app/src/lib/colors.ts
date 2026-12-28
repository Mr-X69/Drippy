export interface PracticalColor {
  name: string;
  hex: string;
}

export const CLOTHING_COLORS: PracticalColor[] = [
  // Neutrals & Monochromes
  { name: "Black", hex: "#111111" },
  { name: "White", hex: "#FFFFFF" },
  { name: "Cream", hex: "#F5F2EB" },
  { name: "Sand", hex: "#C8B89E" },
  { name: "Beige", hex: "#D9CEBD" },
  { name: "Heather Grey", hex: "#A8A8A8" },
  { name: "Slate", hex: "#64748B" },
  { name: "Charcoal", hex: "#333333" },

  // Warm & Earth
  { name: "Brown", hex: "#5C4033" },
  { name: "Rust", hex: "#B75334" },
  { name: "Mustard", hex: "#D4A338" },
  { name: "Yellow", hex: "#E6C641" },

  // Greens
  { name: "Olive", hex: "#2D3A2F" },
  { name: "Forest Green", hex: "#1E3F20" },
  { name: "Sage Green", hex: "#8A9A86" },

  // Blues
  { name: "Sky Blue", hex: "#7AAECE" },
  { name: "Denim Blue", hex: "#4A6B82" },
  { name: "Cobalt", hex: "#0047AB" },
  { name: "Navy", hex: "#1B263B" },

  // Reds & Berries
  { name: "Crimson", hex: "#990000" },
  { name: "Wine / Maroon", hex: "#581825" },

  // Accents
  { name: "Pastel Pink", hex: "#E8B4B8" },
  { name: "Lavender", hex: "#9D8BB2" },
];

export const ALLOWED_COLORS = CLOTHING_COLORS.map((c) => c.name);

export type PaletteFamily = "black" | "white" | "grey" | "earth_beige" | "navy_blue" | "forest_green" | "red" | "orange" | "yellow" | "purple" | "pink";

const families: Record<string, PaletteFamily> = {
  Black: "black", White: "white", Cream: "white", Sand: "earth_beige", Beige: "earth_beige",
  "Heather Grey": "grey", Slate: "grey", Charcoal: "grey", Brown: "earth_beige", Rust: "orange",
  Mustard: "yellow", Yellow: "yellow", Olive: "forest_green", "Forest Green": "forest_green",
  "Sage Green": "forest_green", "Sky Blue": "navy_blue", "Denim Blue": "navy_blue", Cobalt: "navy_blue",
  Navy: "navy_blue", Crimson: "red", "Wine / Maroon": "red", "Pastel Pink": "pink", Lavender: "purple",
};

// sRGB (D65) -> linear RGB -> OKLab -> polar OKLCH. Hue is undefined for greys.
export function hexToOklch(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const [r, g, b] = [1, 3, 5].map(offset => {
    const x = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708*r + 0.5363325363*g + 0.0514459929*b);
  const m = Math.cbrt(0.2119034982*r + 0.6806995451*g + 0.1073969566*b);
  const s = Math.cbrt(0.0883024619*r + 0.2817188376*g + 0.6299787005*b);
  const a = 1.9779984951*l - 2.428592205*m + 0.4505937099*s;
  const axisB = 0.0259040371*l + 0.7827717662*m - 0.808675766*s;
  const chroma = Math.hypot(a, axisB);
  return {
    lightness: 0.2104542553*l + 0.793617785*m - 0.0040720468*s, chroma,
    hue: chroma < 0.00001 ? null : (Math.atan2(axisB, a) * 180 / Math.PI + 360) % 360,
    a, b: axisB,
  };
}

const palette = CLOTHING_COLORS.map(color => {
  const family = families[color.name];
  const neutral = ["black", "white", "grey", "earth_beige"].includes(family);
  return { ...color, ...hexToOklch(color.hex)!, family, neutral };
});

export function describeColor(value?: string) {
  const key = value?.trim().toLowerCase();
  if (!key) return null;
  const exact = palette.find(c => c.name.toLowerCase() === key || c.hex.toLowerCase() === key);
  const coords = exact ?? hexToOklch(key);
  if (!coords) return null;
  // Preserve original coordinates for custom hex values. Only their descriptive name is approximated.
  const distance = (c: typeof palette[number]) =>
    (coords.lightness-c.lightness)**2 + (coords.a-c.a)**2 + (coords.b-c.b)**2;
  const nearest = exact ?? palette.reduce((best,c) => distance(c)<distance(best) ? c : best);
  const tendency = coords.hue === null || coords.chroma < 0.015 ? "neutral"
    : coords.hue < 115 || coords.hue > 350 ? "warm" : "cool";
  return { ...nearest, ...coords, hex: exact?.hex ?? key, tendency };
}
