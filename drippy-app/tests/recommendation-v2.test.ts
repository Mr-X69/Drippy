import { describe, expect, it } from "vitest";
import { ALLOWED_COLORS, CLOTHING_COLORS, describeColor, hexToOklch } from "@/lib/colors";
import { generateDeterministicOutfit, normalizeCategoryToRole, validateOutfitAgainstInventory } from "@/lib/outfit-engine";
import type { WardrobeItem } from "@/lib/db";

const expected = {
  black: ["Black"], white: ["White","Cream"], grey: ["Heather Grey","Slate","Charcoal"],
  earth_beige: ["Brown","Beige","Sand"], orange: ["Rust"], yellow: ["Mustard","Yellow"],
  forest_green: ["Olive","Forest Green","Sage Green"], navy_blue: ["Sky Blue","Denim Blue","Cobalt","Navy"],
  red: ["Crimson","Wine / Maroon"], pink: ["Pastel Pink"], purple: ["Lavender"],
};
const items = (...pairs: [string,string][]): WardrobeItem[] => pairs.map(([category,color], i) => ({
  id:i+1, category,color, name:category, imageUrl:"",tags:[],season:[],favorite:false,createdAt:0,
}));
const inventory = items(["tops","Black"],["tops","Cobalt"],["bottoms","Rust"],["shoes","White"]);
const ids = (previousOutfits: number[][]) => generateDeterministicOutfit({inventory,previousOutfits}).outfit!.pieces.map(p => p.item.id!);

describe("wardrobe colors and recommendation constraints", () => {
  it("uses the same family for every picker name and stored hex", () => {
    expect(Object.values(expected).flat().sort()).toEqual([...ALLOWED_COLORS].sort());
    for (const [family,names] of Object.entries(expected)) for (const name of names) {
      const swatch = CLOTHING_COLORS.find(c => c.name === name)!;
      expect(describeColor(swatch.hex)?.family).toBe(family);
      expect(describeColor(name)).toEqual(describeColor(swatch.hex));
    }
    expect(describeColor("unlisted tone")).toBeNull();
  });
  it("matches reference OKLCH coordinates and suppresses grey hue", () => {
    const red = hexToOklch("#ff0000")!;
    expect(red.lightness).toBeCloseTo(0.62796, 4);
    expect(red.chroma).toBeCloseTo(0.25768, 4);
    expect(red.hue).toBeCloseTo(29.2339, 3);
    expect(hexToOklch("#808080")?.hue).toBeNull();
    expect(hexToOklch("#FFFFFF")?.lightness).toBeCloseTo(1);
  });
  it("chooses a neutral anchor for everyday and intentional contrast for creative", () => {
    const everyday = generateDeterministicOutfit({inventory,mode:"everyday"}).outfit!;
    const creative = generateDeterministicOutfit({inventory,mode:"creative"}).outfit!;
    expect(everyday.top?.id).toBe(1);
    expect(creative.top?.id).toBe(2);
    expect(creative.reasoning).toContain("contrast");
    expect(ids([ids([])])).not.toEqual(ids([]));
  });
  it("locks all requested roles and fails if a required garment is unavailable", () => {
    const wardrobe = [...inventory,...items(["accessories","Black"],["outerwear","Slate"]).map((p,i)=>({...p,id:i+5}))];
    const outfit = generateDeterministicOutfit({inventory:wardrobe,requiredItemIds:[2,5,6]}).outfit!;
    expect(outfit.pieces.map(p=>p.item.id)).toEqual(expect.arrayContaining([2,5,6]));
    expect(validateOutfitAgainstInventory(outfit,wardrobe).isValid).toBe(true);
    expect(generateDeterministicOutfit({inventory:wardrobe,requiredItemIds:[2,99]}).success).toBe(false);
  });
  it("validates inventory roles, explicit categories, one-piece partials and formal constraints", () => {
    expect(normalizeCategoryToRole("tops","Dress shirt")).toBe("top");
    const wardrobe = items(["one-piece","Navy"],["shoes","Red"]);
    wardrobe[1].laundryStatus = "in_wash";
    const partial = generateDeterministicOutfit({inventory:wardrobe}).outfit!;
    expect(partial).toMatchObject({structure:"one_piece",isPartial:true,missingReason:"in_laundry"});
    expect(validateOutfitAgainstInventory(partial,wardrobe).isValid).toBe(true);
    expect(validateOutfitAgainstInventory({onePieceId:1,footwearId:1},wardrobe).isValid).toBe(false);
    expect(validateOutfitAgainstInventory({topId:1,bottomId:2,footwearId:4},inventory).isValid).toBe(false);
    expect(generateDeterministicOutfit({inventory:inventory.map(p=>({...p,tags:["gym"]})),occasion:"formal"}).success).toBe(false);
  });
});
