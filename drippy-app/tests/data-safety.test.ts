import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RootLayout from "@/app/layout";
import {
  db, INITIAL_GARMENTS, safeDeleteWardrobeItem, setFullPlanOutfit,
  saveLook, setPlanSlotPiece, purgeAllLegacySamples,
} from "@/lib/db";

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }),
}));
vi.mock("@/components/BottomNav", () => ({ default: () => null }));
// Server rendering normally skips mount effects. Run them to exercise client startup.
vi.mock("react", async (load) => ({
  ...await load<typeof import("react")>(),
  useEffect: (effect: () => void) => effect(),
}));

const snapshot = () => Promise.all([
  db.wardrobe_items.toArray(), db.outfits.toArray(), db.planned_slots.toArray(),
]);

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.wardrobe_items.bulkAdd([1, 2, 3, 4, 5, 6, 7].map(id => ({
    ...INITIAL_GARMENTS[0], id, category: ["tops","bottoms","shoes","one-piece","shoes","accessories","accessories"][id-1], isSample: id === 1, imageUrl: "",
  })));
  await db.outfits.add({ name: "Saved", itemIds: [1, 2], tags: [], season: [], favorite: true, createdAt: 1 });
  await setFullPlanOutfit("Mon", "campus", 1, 2);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("preserves garments, saved looks and plans on repeated root mounts without a marker", async () => {
  const before = await snapshot();
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  const clears = [db.wardrobe_items, db.outfits, db.planned_slots].map(table => vi.spyOn(table, "clear"));
  for (let i = 0; i < 2; i++) {
    renderToStaticMarkup(createElement(RootLayout, null, null));
    expect(await snapshot()).toEqual(before);
    for (const clear of clears) expect(clear).not.toHaveBeenCalled();
  }
});

it("replaces separates and dresses in both directions including optional roles", async () => {
  await setFullPlanOutfit("Mon", "campus", 1, undefined, 3, 9, "Dress", { onePieceId: 4, accessoryId: 6 });
  const [dress] = await db.planned_slots.toArray();
  expect([dress.topId, dress.bottomId, dress.itemIds]).toEqual([undefined, undefined, [3, 4, 6]]);
  await setPlanSlotPiece("Mon", "campus", "shoes", 5);
  expect((await db.planned_slots.toArray())[0].itemIds).toEqual([5, 4, 6]);
  await setFullPlanOutfit("Mon", "campus", 1, 2, 3);
  const [slot] = await db.planned_slots.toArray();
  expect([slot.onePieceId, slot.accessoryId, slot.itemIds]).toEqual([undefined, undefined, [1, 2, 3]]);
});

it("clears a previous dress when replacing it with separates", async () => {
  await setFullPlanOutfit("Mon", "campus", undefined, undefined, 3, 9, "Dress", { onePieceId: 4 });
  await setFullPlanOutfit("Mon", "campus", 1, 2, 3);
  expect((await db.planned_slots.toArray())[0].onePieceId).toBeUndefined();
});

it.each(["single", "samples"])("removes all references during %s deletion", async mode => {
  await setFullPlanOutfit("Tue", "gym", 1, 2, undefined, 8, "");
  if (mode === "samples") await purgeAllLegacySamples();
  else await safeDeleteWardrobeItem(1);
  const [items, looks, plans] = await snapshot();
  expect(items.map(item => item.id)).toEqual([2,3,4,5,6,7]);
  expect(looks[0].itemIds).toEqual([2]);
  expect(plans.map(p => [p.topId, p.accessoryId, p.itemIds])).toEqual([
    [undefined, undefined, [2]], [undefined, undefined, [2]],
  ]);
});

it("rolls back garment and slot changes if saved outfit cleanup fails", async () => {
  const before = await snapshot();
  vi.spyOn(db.outfits, "update").mockRejectedValueOnce(new Error("write failed"));
  await expect(safeDeleteWardrobeItem(1)).rejects.toThrow("write failed");
  expect(await snapshot()).toEqual(before);
});

it("rejects writes queued behind a garment deletion", async () => {
  const deletion = safeDeleteWardrobeItem(1);
  const writes = Promise.allSettled([
    setFullPlanOutfit("Tue","campus",1,2,3), setPlanSlotPiece("Wed","campus","tops",1),
    saveLook({name:"Stale",itemIds:[1],createdAt:1,favorite:false,tags:[],season:[]}),
  ]);
  await deletion;
  expect((await writes).map(r => r.status)).toEqual(["rejected","rejected","rejected"]);
  expect(await db.planned_slots.count()).toBe(1);
  expect(await db.outfits.count()).toBe(1);
  await expect(setPlanSlotPiece("Fri","campus","tops",2)).rejects.toThrow("category");
});

it("cleans a reference when deletion queues behind the writer", async () => {
  const write = setFullPlanOutfit("Tue", "campus", 1, 2, 3);
  const deletion = safeDeleteWardrobeItem(1);
  await Promise.all([write, deletion]);
  const slot = await db.planned_slots.where({ day: "Tue", track: "campus" }).first();
  expect(slot?.topId).toBeUndefined();
  expect(slot?.itemIds).toEqual([2, 3]);
});
