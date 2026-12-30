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

export function hexToRgb(hex: unknown) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  return [1,3,5].map(i => parseInt(hex.slice(i,i+2),16));
}

export function rgbToHex(r: number, g: number, b: number) {
  const channels = [r,g,b];
  if (!channels.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) return null;
  return "#" + channels.map(v => v.toString(16).padStart(2,"0")).join("").toUpperCase();
}

export function hueDistance(a: number | null, b: number | null) {
  if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  const delta = Math.abs(a % 360 - b % 360) % 360;
  return Math.min(delta, 360 - delta);
}

// Inverse OKLab matrices, clipping out-of-gamut channels to display sRGB.
export function oklchToHex(color?: { lightness: number; chroma: number; hue: number | null } | null) {
  if (!color) return null;
  const {lightness: L, chroma: C, hue} = color;
  if (![L,C,hue === null ? 0 : hue].every(Number.isFinite) || L < 0 || L > 1 ||
      C < 0 || C > 1 || (hue === null && C >= 0.00001)) return null;
  const angle = ((hue ?? 0) % 360) * Math.PI / 180;
  const a = C * Math.cos(angle), b = C * Math.sin(angle);
  const l = (L + 0.3963377774*a + 0.2158037573*b)**3;
  const m = (L - 0.1055613458*a - 0.0638541728*b)**3;
  const s = (L - 0.0894841775*a - 1.291485548*b)**3;
  const channel = (v: number) => Math.round(255 * Math.max(0, Math.min(1,
    v <= 0.0031308 ? 12.92*v : 1.055*v**(1/2.4)-0.055)));
  return rgbToHex(channel(4.0767416621*l-3.3077115913*m+0.2309699292*s),
    channel(-1.2684380046*l+2.6097574011*m-0.3413193965*s),
    channel(-0.0041960863*l-0.7034186147*m+1.707614701*s));
}

// sRGB (D65) -> linear RGB -> OKLab -> polar OKLCH. Hue is undefined for greys.
export function hexToOklch(hex: unknown) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(channel => {
    const x = channel / 255;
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

// Read-only approximations for imported labels. Never change the stored label,
// the intake palette or exact custom hex coordinates.
const shades = new Map<string,string>(Object.entries({
  burgundy:"#800020", camel:"#C19A6B", indigo:"#39447C", ivory:"#FFFFF0", maroon:"#800020", wine:"#722F37",
  tan:"#D2B48C", grey:"#808080", "light grey":"#D3D3D3", "dark grey":"#484848",
  teal:"#008080", "dark teal":"#00595B", "light teal":"#68C9C0",
  blue:"#3264BC", "light blue":"#ADD8E6", "dark blue":"#132E65", "navy blue":"#1B263B",
  orange:"#ED791C", "burnt orange":"#BF500C", purple:"#804098", "deep purple":"#51236A",
  pink:"#E98EAC", red:"#CB303C", green:"#348658", "off white":"#FAF9F5",
  mehendi:"#74752B", mehndi:"#74752B", kesari:"#FF9933", saffron:"#FF9933",
  rani:"#D51A78", "rani pink":"#D51A78", "peacock blue":"#006C83", pista:"#BAD59D",
  "golden yellow":"#EDB526",
}));

export function metallicFinish(value: unknown) {
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase().replace(/[-_\s]+/g," ");
  return /^(metallic )?(gold|silver|rose gold|bronze|copper|antique gold|champagne gold|golden)( tone| metallic)?$/.test(key)
    ? key : undefined;
}

export function describeColor(value?: unknown) {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[-_\s]+/g," ").replace(/\bgray\b/g,"grey");
  if (!key) return null;
  const exact = palette.find(c => c.name.toLowerCase() === key || c.hex.toLowerCase() === key);
  const shade = shades.get(key);
  const coords = exact ?? hexToOklch(shade ?? key);
  if (!coords) return null;
  // Preserve original coordinates for custom hex values. Only their descriptive name is approximated.
  const distance = (c: typeof palette[number]) =>
    (coords.lightness-c.lightness)**2 + (coords.a-c.a)**2 + (coords.b-c.b)**2;
  const nearest = exact ?? (key === "#f5f5dc" ? palette.find(c => c.name === "Beige")! : palette.reduce((best,c) => distance(c)<distance(best) ? c : best));
  const tendency = coords.hue === null || coords.chroma < 0.01 ? "neutral"
    : coords.hue < 115 || coords.hue > 350 ? "warm" : "cool";
  const neutral = exact?.neutral ?? (coords.chroma < 0.025 || (nearest.neutral && coords.chroma < 0.09));
  return { ...nearest, ...coords, neutral, hex: exact?.hex ?? shade ?? key, tendency,
    name: shade ? value.trim() : nearest.name, approximate: !!shade };
}
