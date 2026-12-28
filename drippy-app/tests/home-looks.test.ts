import "fake-indexeddb/auto";
import {beforeEach,expect,it} from "vitest";
import {db,saveLook,safeDeleteWardrobeItem,type WardrobeItem} from "@/lib/db";
import {dailyStorageKey,readDailySelection,restoreDailySelection} from "@/lib/daily-look";
import {generateDeterministicOutfit,validateOutfitAgainstInventory} from "@/lib/outfit-engine";
import {reuseSavedLook,savedLookDraft} from "@/lib/saved-looks";

const inventory: WardrobeItem[] = ["tops","bottoms","shoes","shoes"].map((category,index) => ({
  id:index+1,name:"Piece "+index,category,color:"Black",imageUrl:"",tags:[],season:[],favorite:false,createdAt:0,
}));

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.wardrobe_items.bulkAdd(inventory);
});

it("restores exactly the dated selection and rejects garments now unavailable", () => {
  const today = dailyStorageKey("2026-04-01","creative");
  const storage = {getItem:(key:string) => key === today ? '{"ids":[1,2,4],"locked":[1]}' : null};
  expect(readDailySelection(storage,dailyStorageKey("2026-04-02","creative"))).toBeUndefined();
  const selection = readDailySelection(storage,today)!;
  expect(restoreDailySelection(inventory,"creative",null,selection)?.footwear?.id).toBe(4);
  const changed = inventory.map(item => item.id === 4 ? {...item,laundryStatus:"in_wash" as const} : item);
  expect(restoreDailySelection(changed,"creative",null,selection)).toBeUndefined();
  expect(restoreDailySelection(inventory.slice(0,2),"creative",null,{ids:[1,2],locked:[]})?.isPartial).toBe(true);
});

it("samples comparable real outfit cores and avoids previous matches", () => {
  const first = generateDeterministicOutfit({inventory,sample:0}).outfit!;
  const other = generateDeterministicOutfit({inventory,sample:0.99}).outfit!;
  expect(first.footwear?.id).not.toEqual(other.footwear?.id);
  const alternate = generateDeterministicOutfit({inventory,sample:0,avoidRepeatCore:true,
    previousOutfits:[first.pieces.map(p => p.item.id!)]}).outfit!;
  expect(alternate.footwear?.id).toBe(other.footwear?.id);
  expect(validateOutfitAgainstInventory(alternate,inventory).isValid).toBe(true);
});

it("atomically reuses saved identities and protects occupied days, laundry and deleted pieces", async () => {
  const fit = generateDeterministicOutfit({inventory}).outfit!;
  const data = savedLookDraft(fit,"everyday","Synthetic forecast");
  const id = await saveLook(data);
  expect(await db.outfits.get(id)).toMatchObject({itemIds:[1,2,3],description:fit.reasoning,weatherSummary:"Synthetic forecast"});
  expect(await reuseSavedLook(id,"Mon")).toBe("saved");
  expect(await reuseSavedLook(id,"Mon")).toBe("occupied");
  await db.wardrobe_items.update(3,{laundryStatus:"in_wash"});
  await expect(reuseSavedLook(id,"Tue")).rejects.toThrow("unavailable");
  await expect(saveLook({...data},id)).rejects.toThrow("laundry");
  expect(await db.planned_slots.count()).toBe(1);
  await safeDeleteWardrobeItem(3);
  expect(await db.outfits.get(id)).toMatchObject({removedItemCount:1,itemIds:[1,2]});
  await expect(reuseSavedLook(id,"Tue")).rejects.toThrow("unavailable");
  await saveLook({...data,itemIds:[1,2,4]},id);
  expect(await db.outfits.get(id)).toMatchObject({removedItemCount:0,itemIds:[1,2,4]});
  expect(await reuseSavedLook(id,"Tue")).toBe("saved");
  await db.outfits.delete(id);
  expect(await db.wardrobe_items.count()).toBe(3);
});
