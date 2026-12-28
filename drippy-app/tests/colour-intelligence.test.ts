import { expect, it } from "vitest";
import { describeColor, hexToRgb, rgbToHex, hueDistance, hexToOklch, oklchToHex, ALLOWED_COLORS } from "@/lib/colors";
import { generateDeterministicOutfit } from "@/lib/outfit-engine";
import { parseSuggestion } from "@/lib/garment-vision";

const matrix = [
  ["Black","111111","black",true,"neutral"],
  ["White","FFFFFF","white",true,"neutral"],
  ["Cream","F5F2EB","white",true,"neutral"],
  ["Sand","C8B89E","earth_beige",true,"warm"],
  ["Beige","D9CEBD","earth_beige",true,"warm"],
  ["Heather Grey","A8A8A8","grey",true,"neutral"],
  ["Slate","64748B","grey",true,"cool"],
  ["Charcoal","333333","grey",true,"neutral"],
  ["Brown","5C4033","earth_beige",true,"warm"],
  ["Rust","B75334","orange",false,"warm"],
  ["Mustard","D4A338","yellow",false,"warm"],
  ["Yellow","E6C641","yellow",false,"warm"],
  ["Olive","2D3A2F","forest_green",false,"cool"],
  ["Forest Green","1E3F20","forest_green",false,"cool"],
  ["Sage Green","8A9A86","forest_green",false,"cool"],
  ["Sky Blue","7AAECE","navy_blue",false,"cool"],
  ["Denim Blue","4A6B82","navy_blue",false,"cool"],
  ["Cobalt","0047AB","navy_blue",false,"cool"],
  ["Navy","1B263B","navy_blue",false,"cool"],
  ["Crimson","990000","red",false,"warm"],
  ["Wine / Maroon","581825","red",false,"warm"],
  ["Pastel Pink","E8B4B8","pink",false,"warm"],
  ["Lavender","9D8BB2","purple",false,"cool"],
] as const;

it.each(matrix)("pins %s and round-trips its sRGB channels", (name,code,family,neutral,tendency) => {
  const hex = "#" + code;
  const c = describeColor(name)!;
  expect(c).toMatchObject({name,hex,family,neutral,tendency});
  expect(describeColor(hex.toLowerCase())).toEqual(c);
  expect(c.lightness).toBeGreaterThan(0);
  expect(c.lightness).toBeLessThanOrEqual(1);
  expect(c.chroma).toBeGreaterThanOrEqual(0);
  if (c.chroma < 0.00001) expect(c.hue).toBeNull();
  else expect(c.hue! >= 0 && c.hue! < 360).toBe(true);
  expect(oklchToHex(c)).toBe(hex);
});

it("checks coverage, reference primaries and circular distances", () => {
  expect(matrix.map(row=>row[0])).toEqual(ALLOWED_COLORS);
  expect(hexToRgb("#00FF80")).toEqual([0,255,128]);
  expect(rgbToHex(0,255,128)).toBe("#00FF80");
  expect(hexToOklch("#00FF00")!.lightness).toBeCloseTo(0.86644,5);
  expect(hexToOklch("#0000FF")!.hue).toBeCloseTo(264.052,3);
  expect(oklchToHex({lightness:0.62796,chroma:0.25768,hue:29.234})).toBe("#FF0000");
  expect(oklchToHex({lightness:0,chroma:0,hue:null})).toBe("#000000");
  expect(hueDistance(355,5)).toBe(10);
  expect(hueDistance(-90,90)).toBe(180);
  expect(hueDistance(null,0)).toBeNull();
});

it("rejects malformed coordinates and invented secondary swatches", () => {
  for (const bad of [undefined,null,{},42,"#123","#12345678","rainbow"]) expect(describeColor(bad)).toBeNull();
  expect(rgbToHex(-1,0,0)).toBeNull();
  expect(oklchToHex({lightness:NaN,chroma:0,hue:null})).toBeNull();
  expect(oklchToHex({lightness:0.6,chroma:0.2,hue:null})).toBeNull();
  expect(() => parseSuggestion({name:"Shirt",category:"Top",color:"White",secondaryColor:"rainbow",occasions:[],uncertain:false})).toThrow("Invalid detail");
});

function look(colors:string[], secondaryColor?:string, mode:"creative"|"everyday"="everyday") {
  const inventory = colors.map((color,i)=>({
    id:i+1, category:["tops","bottoms","shoes"][i], name:"Piece", color,
    secondaryColor:i===0 ? secondaryColor : undefined, imageUrl:"",tags:[],season:[],favorite:false,createdAt:0,
  }));
  return generateDeterministicOutfit({inventory,mode}).outfit!;
}

it("evaluates actual garments including secondary hues and missing data", () => {
  expect(look(["Yellow","Cobalt"]).reasoning).toContain("complementary contrast");
  expect(look(["Rust","Mustard"]).reasoning).toContain("analogous");
  expect(look(["Navy","Cobalt"]).reasoning).toContain("monochromatic");
  expect(look(["Navy","Cream"]).reasoning).toContain("neutral balance");
  expect(look(["Lavender","Yellow"],"Forest Green").reasoning).toContain("split-complementary");
  expect(look(["Cobalt","Yellow"],"#0047AB").breakdown).toEqual(look(["Cobalt","Yellow"]).breakdown);
  expect(look(["","unknown"]).breakdown.colorScore).toBe(0);
});

it("rewards contrast, tempers crowded palettes and distinguishes modes", () => {
  const score = (colors:string[]) => look(colors).breakdown.colorScore;
  expect(score(["White","Black"])).toBeGreaterThan(score(["Black","Black"]));
  const pair = ["Yellow","Cobalt","White"];
  const bold = look(pair,undefined,"creative");
  expect(bold.reasoning).toContain("Warm and cool");
  expect(bold.reasoning).toContain("Muted tones");
  expect(bold.breakdown.colorScore).toBeGreaterThan(score(pair));
  expect(score(pair)).toBeGreaterThan(score(["Yellow","Cobalt","Crimson"]));
});
