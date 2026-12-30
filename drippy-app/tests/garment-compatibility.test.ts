import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { generateDeterministicOutfit as recommend, getGarmentFormality, validateOutfitAgainstInventory } from "@/lib/outfit-engine";
import { db, setDayOccasion, setDayRestStatus, setPlanSlotPiece, type WardrobeItem } from "@/lib/db";
import { curatePlanner } from "@/lib/weekly-planner";

const garment = (category: string, name: string, extra: Partial<WardrobeItem> = {}): WardrobeItem =>
  ({ category, name, color:"Black", tags:[], season:[], favorite:false, imageUrl:"", createdAt:0, ...extra });
const top = garment("tops","White dress shirt",{color:"White"});
const pants = garment("bottoms","Tailored trousers");
const shoes = garment("shoes","Leather Oxfords");
const slides = garment("shoes","Shower slides",{favorite:true,tags:["gym"]});
const swim = garment("bottoms","Board shorts");
const rows = (...items: WardrobeItem[]) => items.map((item,i) => ({...item,id:i+1}));
const heat = {date:"2026-07-01",minTemperature:27,maxTemperature:35,weatherCode:0,category:"clear" as const,
  condition:"Sunny",windSpeed:4,rainfall:0,precipitationProbability:0};

it.each(["everyday","creative"] as const)("%s protects formal cores and their locks even with history", mode => {
  for (const bottom of [swim,garment("bottoms","Shorts",{tags:["swimming trunks"]})]) {
    const inventory = rows(top,bottom,slides);
    expect(recommend({inventory,occasion:"formal",mode}).success).toBe(false);
    expect(validateOutfitAgainstInventory({topId:1,bottomId:2,footwearId:3},inventory,"formal").isValid).toBe(false);
  }
  const inventory = rows(top,pants,shoes,slides);
  const options = {inventory,mode,occasion:"formal" as const,previousOutfits:[[1,2,3]],replaceOutfit:[1,2,3]};
  expect(recommend(options).outfit?.footwear?.id).toBe(3);
  expect(recommend({...options,requiredItemIds:[4]}).success).toBe(false);
  expect(recommend({...options,inventory:rows(top,pants,slides)})).toMatchObject({
    isPartial:true,missingReason:"incompatible",outfit:{top:{id:1},bottom:{id:2}},
  });
  expect(recommend({...options,inventory:rows(top,pants,{...shoes,laundryStatus:"in_wash"})})).toMatchObject({
    isPartial:true,missingReason:"in_laundry",
  });
  expect(recommend({inventory:rows(garment("tops","Beach tee"),swim,slides),mode}).outfit?.footwear?.id).toBe(3);
});

it.each(["dinner","work","smart_casual"] as const)("%s respects functional shoes across ordering and ID changes",occasion => {
  const base = [garment("tops","Polo"),garment("bottoms","Chinos")];
  const loafers = garment("shoes","Penny loafers");
  const sandals = garment("shoes","Flip-flops",{formality:"formal"});
  for (const inventory of [rows(...base,slides,sandals,loafers),rows(loafers,...base,sandals,slides).reverse()]) {
    expect(recommend({inventory,occasion}).outfit?.footwear?.name).toBe(loafers.name);
  }
});

it("distinguishes activity evidence from ordinary sneakers and broad gym tags",()=>{
  const base = [garment("tops","Training vest"),garment("bottoms","Shorts",{style:"athletic"})];
  const casual = garment("shoes","Running-inspired lifestyle sneakers");
  for (const shoe of [garment("shoes","Road running shoes"),garment("shoes","Trainers",{subCategory:"Cross-training"}),
    garment("shoes","Sneakers",{tags:["workout"]})]) {
    const inventory = rows(...base,casual,slides,shoes,shoe);
    expect(recommend({inventory,occasion:"gym"}).outfit?.footwear?.id).toBe(6);
    expect(recommend({inventory:inventory.slice(0,-1),occasion:"gym"}).success).toBe(false);
  }
});

it("keeps ambiguous metadata available without inventing a dress code",()=>{
  const unknown = garment("shoes","Pair 8");
  expect(getGarmentFormality(unknown)).toBeUndefined();
  expect(getGarmentFormality(garment("tops","Tee",{tags:["presentation / formal"]}))).toBe("casual");
  expect(getGarmentFormality(garment("tops","Casual shirt"))).toBe("casual");
  expect(getGarmentFormality(garment("shoes","Chelsea boots"))).toBe("smart_casual");
  expect(recommend({inventory:rows(top,pants,unknown),occasion:"formal"}).isPartial).toBe(false);
  expect(recommend({inventory:rows(top,pants,unknown,shoes),occasion:"formal"}).outfit?.footwear?.id).toBe(4);
});

it("repeats the only suitable formal core while preserving manual and resting days", async () => {
  await db.wardrobe_items.bulkAdd(rows(top,pants,shoes,slides,swim));
  await setPlanSlotPiece("Mon","campus","tops",1);
  await setDayRestStatus("Tue","campus",true);
  await setDayOccasion("Wed","campus","formal");
  await setDayOccasion("Thu","campus","formal");
  const read = () => db.planned_slots.toArray();
  const protectedSlots = (await read()).filter(s => ["Mon","Tue"].includes(s.day));
  await curatePlanner(null);
  const week = await read();
  expect(week.filter(s => ["Mon","Tue"].includes(s.day))).toEqual(protectedSlots);
  for (const day of ["Wed","Thu"]) {
    expect(week.find(s => s.day === day)?.itemIds).toEqual([1,2,3]);
  }
});

it("retains late temperature matches without increasing the pool or overriding locks",()=>{
  const heavy = Array.from({length:12},(_,i)=>garment("tops","Heavy wool sweater "+i,{favorite:true}));
  const light = garment("tops","Linen shirt");
  const base = [garment("bottoms","Shorts"),garment("shoes","Sandals")];
  for (const position of [0,8,12]) {
    const tops = [...heavy];
    tops.splice(position,0,light);
    const inventory = rows(...tops,...base);
    const options = {inventory,weather:heat,previousOutfits:[[position+1,14,15]]};
    expect(recommend(options).outfit?.top?.name).toBe(light.name);
    const locked = inventory.find(p=>p.name===heavy[11].name)!;
    expect(recommend({...options,requiredItemIds:[locked.id]}).outfit?.top?.id).toBe(locked.id);
    locked.laundryStatus = "in_wash";
    expect(recommend({...options,requiredItemIds:[locked.id]}).success).toBe(false);
  }
});

it("resolves equally rated alternatives by garment information before database IDs",()=>{
  const tops = Array.from({length:14},(_,i)=>garment("tops","Tee "+i));
  const choose = (items:WardrobeItem[]) => recommend({inventory:rows(...items,pants,shoes)}).outfit!.top!.name;
  expect(choose(tops)).toBe(choose(tops.reverse()));
});
