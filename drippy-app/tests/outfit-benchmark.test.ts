import { expect, it } from "vitest";
import { generateDeterministicOutfit as recommend, validateOutfitAgainstInventory } from "@/lib/outfit-engine";
import type { OutfitOccasion } from "@/lib/outfit-engine";
import type { WardrobeItem } from "@/lib/db";
import type { WeatherData } from "@/lib/weather";

const piece = (id: number, category: string, color: string, extra: Partial<WardrobeItem> = {}): WardrobeItem => ({
  id, category, color, name: "Garment " + id, imageUrl: "", tags: [], season: [], favorite: false, createdAt: id, ...extra,
});
const wardrobe = [
  piece(1,"tops","White",{subCategory:"Dress Shirt",formality:"formal"}),
  piece(2,"tops","Cobalt",{formality:"smart casual",pattern:"Stripes",tags:["fitted"]}),
  piece(3,"tops","Black",{tags:["gym"]}),
  piece(4,"bottoms","Charcoal",{formality:"formal",tags:["wide-leg"]}),
  piece(5,"bottoms","Rust",{formality:"smart casual",pattern:"Checks"}),
  piece(6,"bottoms","Black",{tags:["gym"],subCategory:"Shorts"}),
  piece(7,"shoes","Black",{formality:"formal"}),
  piece(8,"shoes","White",{tags:["gym"]}),
  piece(9,"one-piece","Navy",{formality:"smart casual"}),
  piece(10,"outerwear","Black",{name:"Wool overcoat",season:["winter"]}),
  piece(11,"outerwear","Slate",{name:"Waterproof shell",formality:"casual"}),
  piece(12,"accessories","Cream",{laundryStatus:"in_wash"}),
  piece(13,"tops","White",{formality:"smart casual",tags:["fitted"],occasions:["Dinner"]}),
  piece(14,"shoes","Navy",{formality:"smart casual"}),
];
const weather = (temperature: number, category: WeatherData["category"] = "clear"): WeatherData => ({
  temperature, category, precipitation: category === "rain" ? 2 : 0, apparentTemperature: temperature,
  humidity: 50, weatherCode: 0, condition: category, isDay: true, windSpeed: 0, summary: category,
  latitude: 0, longitude: 0, fetchedAt: 0,
});
const ids = (result: ReturnType<typeof recommend>) => result.outfit?.pieces.map(p => p.item.id!);
const select = (...keys: number[]) => wardrobe.filter(p => keys.includes(p.id!));

it.each(["college","smart_casual","work","formal","dinner","gym"] as OutfitOccasion[])("%s produces eligible wearable roles", occasion => {
  const result = recommend({inventory:wardrobe,occasion});
  expect(result.success).toBe(true);
  expect(validateOutfitAgainstInventory(result.outfit!,wardrobe,occasion).isValid).toBe(true);
  expect(ids(result)).not.toContain(12);
  if (occasion === "gym") expect(ids(result)).toEqual([3,6,8]);
  if (["smart_casual","work","formal","dinner"].includes(occasion)) {
    for (const id of [3,6,8]) expect(ids(result)).not.toContain(id);
  }
});

it("ranks dinner-tagged smart casual garments higher with equal fit and shade", () => {
  const duplicate = {...wardrobe.find(p => p.id === 13)!,id:1,name:"Other fitted shirt",occasions:[]};
  expect(ids(recommend({inventory:[duplicate,...select(13,5,14)],occasion:"dinner"}))).toContain(13);
});

it("rejects formal bases rescued by a dress shoe and rejects gym partials", () => {
  const casual = [piece(20,"tops","White",{formality:"casual"}),piece(21,"bottoms","Black",{formality:"casual"}),...select(7)];
  expect(recommend({inventory:casual,occasion:"formal"}).success).toBe(false);
  expect(validateOutfitAgainstInventory({topId:13,top:wardrobe[1],bottomId:4,footwearId:7},wardrobe).isValid).toBe(false);
  expect(validateOutfitAgainstInventory({topId:13,bottomId:4,footwearId:7,isPartial:true},wardrobe).isValid).toBe(false);
  expect(validateOutfitAgainstInventory({topId:3,bottomId:6,isPartial:true},wardrobe,"gym").isValid).toBe(false);
});

it("ranks a warm layer in cold weather, skips it in heat and finds rain protection", () => {
  const inventory = select(1,4,7,10,11);
  expect(ids(recommend({inventory,weather:weather(7)}))).toContain(10);
  expect(ids(recommend({inventory,weather:weather(31)}))).not.toContain(10);
  expect(ids(recommend({inventory,weather:weather(20,"rain")}))).toContain(11);
});

it("checks monochromatic, complementary, neutral and high-contrast palettes", () => {
  const outfit = (a: string,b: string) => recommend({inventory:[piece(1,"tops",a),piece(2,"bottoms",b)]}).outfit!;
  expect(outfit("Cobalt","Navy").reasoning).toMatch(/monochromatic/i);
  expect(outfit("Cobalt","Yellow").reasoning).toMatch(/complementary/i);
  expect(outfit("Black","White").reasoning).toMatch(/neutral palette.*strong/i);
  expect(outfit("Black","White").breakdown.colorScore).toBeGreaterThan(outfit("Black","Black").breakdown.colorScore);
});

it("prefers one pattern in Everyday and explains proportion from recorded fit", () => {
  const solid = {...wardrobe.find(p => p.id === 5)!,id:15,pattern:"Solid"};
  const result = recommend({inventory:[...select(2,5,14),solid]});
  expect(ids(result)).toContain(15);
  expect(recommend({inventory:select(13,4,14)}).outfit?.reasoning).toMatch(/fitted piece.*relaxed/i);
});

it("retains one-piece partials and distinguishes incompatible footwear from laundry", () => {
  const result = recommend({inventory:select(8,9),occasion:"dinner"});
  expect(result).toMatchObject({isPartial:true,outfit:{structure:"one_piece",onePiece:{id:9}}});
  expect(result.outfit?.missingExplanation).not.toMatch(/laundry/i);
  const inWash = {...wardrobe.find(p => p.id === 14)!,laundryStatus:"in_wash" as const};
  expect(recommend({inventory:[...select(9),inWash]})).toMatchObject({isPartial:true,missingReason:"in_laundry"});
  expect(recommend({inventory:select(13)}).success).toBe(false);
  expect(recommend({inventory:[]}).reasonCode).toBe("EMPTY_INVENTORY");
});

it("returns another valid combination and preserves a required garment", () => {
  const inventory = select(2,4,5,7,13,14);
  const first = ids(recommend({inventory,requiredItemIds:[2]}))!;
  const next = ids(recommend({inventory,requiredItemIds:[2],previousOutfits:[first]}))!;
  expect(next).not.toEqual(first);
  expect(next).toContain(2);
});

it("measures deterministic warm recommendation latency", () => {
  const swatches = ["White","Black","Cobalt","Rust","Cream","Navy","Slate","Mustard","Olive","Sage Green","Yellow","Brown"];
  for (const size of [30,150,600,1500]) {
    const inventory = Array.from({length:size},(_,i)=>piece(i+1,["tops","bottoms","shoes","outerwear","accessories"][i%5],swatches[i%swatches.length]));
    const options = {inventory,mode:"creative" as const,weather:weather(9,"rain")};
    const expected = ids(recommend(options));
    expect(expected?.length).toBeGreaterThanOrEqual(3);
    const timings = Array.from({length:9},()=>{
      const start = performance.now();
      const result = recommend(options);
      const elapsed = performance.now()-start;
      expect(ids(result)).toEqual(expected);
      return elapsed;
    }).sort((a,b)=>a-b);
    console.info(`Outfit benchmark ${size} garments: median ${timings[4].toFixed(2)} ms`);
  }
});
