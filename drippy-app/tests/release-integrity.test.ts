import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { db, editWardrobeItem, saveLook, setFullPlanOutfit } from "@/lib/db";
import { exportBackup, exportBackupBlob, parseBackup, restoreBackup } from "@/lib/backup";
import { generateDeterministicOutfit } from "@/lib/outfit-engine";
import { isPlanLocked } from "@/lib/weekly-planner";

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.wardrobe_items.bulkAdd(["tops","bottoms","shoes","one-piece","outerwear","accessories"].map((category,i) => ({
    id:i+1, category, name:"Piece "+i, color:"Black", createdAt:i, favorite:false,
    tags:[], season:[], imageUrl:"data:image/jpeg;base64,AAAA#" + i,
  })));
  await setFullPlanOutfit("Mon","campus",1,2,3,90,"Old score",{isLocked:true,outerwearId:5,accessoryId:6});
  await setFullPlanOutfit("Tue","gym",1,2,3,80,"Old score",{isLocked:false,isRestDay:true,occasion:"gym"});
  await setFullPlanOutfit("Wed","campus",undefined,undefined,3,75,"Dress",{onePieceId:4});
  await saveLook({name:"Keep",itemIds:[1,2,3],tags:[],season:[],createdAt:1,favorite:false});
});

it("cancels without writes, then removes only conflicting roles across tracks and keeps lock and rest state", async () => {
  const before = await exportBackup();
  const cancel = vi.fn(() => false);
  expect(await editWardrobeItem(1,{category:"bottoms"},cancel)).toBeNull();
  expect(cancel.mock.calls).toHaveLength(1);
  expect(await exportBackup()).toEqual(before);
  await editWardrobeItem(1,{category:"bottoms"},conflicts => conflicts.length === 2);
  const after = await exportBackup();
  expect(after.wardrobe[0].category).toBe("bottoms");
  expect(after.outfits).toEqual(before.outfits);
  const [mon,tue,wed] = after.slots;
  expect(mon).toMatchObject({itemIds:[2,3,5,6],bottomId:2,footwearId:3,outerwearId:5,accessoryId:6});
  expect(isPlanLocked(mon)).toBe(true);
  expect(tue).toMatchObject({itemIds:[2,3],isLocked:false,isRestDay:true,occasion:"gym"});
  for (const slot of [mon,tue]) {
    expect(slot.topId).toBeUndefined();
    expect(slot.reasoning).toBeUndefined();
    expect(slot.harmonyScore).toBeUndefined();
  }
  expect(wed).toEqual(before.slots[2]);
  const file = JSON.parse(await (await exportBackupBlob()).text());
  await restoreBackup(file);
  expect(await exportBackup()).toEqual(file);
});

it("does not touch assignments for name changes or role-compatible aliases", async () => {
  const before = await exportBackup();
  const confirm = vi.fn(() => false);
  await editWardrobeItem(1,{name:"Updated"},confirm);
  await editWardrobeItem(1,{category:"top"},confirm);
  expect(confirm).not.toHaveBeenCalled();
  expect((await exportBackup()).slots).toEqual(before.slots);
});

it("rolls back the garment and first repair if the next slot write fails", async () => {
  const before = await exportBackup();
  const put = db.planned_slots.put.bind(db.planned_slots);
  const spy = vi.spyOn(db.planned_slots,"put").mockImplementationOnce(slot => put(slot))
    .mockRejectedValueOnce(new Error("Interrupted"));
  try {
    await expect(editWardrobeItem(1,{category:"shoes"},()=>true)).rejects.toThrow("Interrupted");
    expect(await exportBackup()).toEqual(before);
  } finally { spy.mockRestore(); }
});

it("rejects malformed optional fields before replacing any records", async () => {
  const original = await exportBackup();
  const badFields = {
    subCategory:2, secondaryColor:false, pattern:42, style:[], formality:{}, brand:7,
    occasion:[], occasions:["work",2], laundryStatus:"unknown", updatedAt:"now",
    isSample:1, inLaundry:"false", tags:[null], season:"summer", id:-1,
  };
  for (const [key,value] of Object.entries(badFields)) {
    const bad = structuredClone(original);
    Object.assign(bad.wardrobe[0],{[key]:value});
    expect(()=>parseBackup(bad)).toThrow();
    await expect(restoreBackup(bad)).rejects.toThrow();
  }
  for (const [table,fields] of [
    ["outfits",{occasion:1,lastWorn:"today",removedItemCount:-1,itemIds:[999]}],
    ["slots",{isLocked:1,isRestDay:"no",occasion:[],reasoning:false,harmonyScore:Infinity,day:["Mon"]}],
  ] as const) {
    for (const [key,value] of Object.entries(fields)) {
      const bad = structuredClone(original);
      Object.assign(bad[table][0],{[key]:value});
      await expect(restoreBackup(bad)).rejects.toThrow();
    }
  }
  for (const invalid of [{country:1},{admin1:false},{type:["manual"]}]) {
    await expect(restoreBackup({...original,location:{type:"manual",name:"City",latitude:0,longitude:0,...invalid}})).rejects.toThrow();
  }
  expect(await exportBackup()).toEqual(original);
});

it("ignores malformed legacy styling evidence without mutating inventory", async () => {
  const {wardrobe} = await exportBackup();
  Object.assign(wardrobe[0],{pattern:42,brand:5,occasions:"gym",formality:2,subCategory:[],tags:[false]});
  const fit = generateDeterministicOutfit({inventory:wardrobe,requiredItemIds:[1]});
  expect(fit.outfit?.top?.id).toBe(1);
  expect(wardrobe[0].pattern).toBe(42);
});

it.each([
  [2,"bottomId"], [3,"footwearId"], [4,"onePieceId"], [5,"outerwearId"], [6,"accessoryId"],
] as const)("repairs all references to garment %i in %s", async (id, field) => {
  const before = await exportBackup();
  expect(before.slots.some(slot => slot[field] === id)).toBe(true);
  await editWardrobeItem(id,{category:"tops"},()=>true);
  const after = parseBackup(await exportBackup());
  for (const slot of after.slots) {
    expect(slot[field]).not.toBe(id);
    expect(slot.itemIds).not.toContain(id);
  }
  expect(after.outfits).toEqual(before.outfits);
});

it("explains an emptied assignment and retains a legacy lock on remaining pieces", async () => {
  await setFullPlanOutfit("Fri","campus",1,undefined,undefined);
  await db.planned_slots.update(1,{isLocked:undefined});
  await editWardrobeItem(1,{category:"bottoms"},lines => {
    expect(lines.join(" ")).toContain("empty, eligible for automatic planning");
    return true;
  });
  const {slots} = await exportBackup();
  expect(isPlanLocked(slots[0])).toBe(true);
  expect(slots.find(slot => slot.day === "Fri")?.itemIds).toEqual([]);
});

it("round trips optional-free v1 rows with legacy category aliases", async () => {
  const original = await exportBackup();
  original.wardrobe[0].category = "top";
  original.wardrobe[1].category = "bottom";
  original.wardrobe[2].category = "footwear";
  delete original.slots[0].isLocked;
  await restoreBackup(original);
  expect(await exportBackup()).toEqual(original);
});
