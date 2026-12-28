import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { auditWardrobeRecords, db, setFullPlanOutfit } from "@/lib/db";
import { readPickerMetadata, readPlannerSnapshot, readWardrobeMetadata } from "@/lib/wardrobe-index";
import { generateDeterministicOutfit } from "@/lib/outfit-engine";

const inventory = ["tops", "bottoms", "shoes", "TOPS", "dress", "one_piece", "tops"].map((category,i) => ({
  id: i+1, name: category, category, color: "Black", tags: [], season: [], favorite: false,
  createdAt: 10-i, imageUrl: "data:image/jpeg;base64,AAAA#" + i,
}));

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.wardrobe_items.bulkAdd(inventory);
  await db.wardrobe_items.update(7, {laundryStatus:"in_wash"});
});

it("reads only assigned IDs for weekly status and only matching categories for a picker", async () => {
  const all = vi.spyOn(db.wardrobe_items, "toArray");
  const reads = vi.spyOn(db.wardrobe_items, "bulkGet");
  try {
    expect((await readPlannerSnapshot()).items).toEqual([]);
    expect(reads).not.toHaveBeenCalled();
    await setFullPlanOutfit("Mon","campus",1,2,3);
    reads.mockClear();
    const plan = await readPlannerSnapshot();
    expect(reads.mock.calls.map(call => call[0])).toEqual([[1,2,3]]);
    expect(plan.items.every(item => !item.imageUrl)).toBe(true);
    reads.mockClear();
    expect((await readPickerMetadata("tops")).map(row => row.id)).toEqual([1,4]);
    expect(reads.mock.calls.map(call => call[0])).toEqual([[1,4,7]]);
    expect((await readPickerMetadata("one_piece")).map(row => row.id)).toEqual([5,6]);
    expect(all).not.toHaveBeenCalled();
  } finally {
    reads.mockRestore();
    all.mockRestore();
  }
});

it("keeps the same recommendation, scores and ordering without original images", async () => {
  const original = await db.wardrobe_items.toArray();
  const metadata = await readWardrobeMetadata();
  expect(metadata).toEqual(original.map(item => ({...item, imageUrl:""})));
  for (const mode of ["creative","everyday"] as const) {
    const result = generateDeterministicOutfit({inventory: original, mode});
    expect(result.outfit).toBeDefined();
    expect(generateDeterministicOutfit({inventory: metadata, mode})).toEqual(
      JSON.parse(JSON.stringify(result, (key,value) => key === "imageUrl" ? "" : value)));
  }
});

it("classifies legacy duplicates before omitting URLs from the Settings report", async () => {
  await db.wardrobe_items.where("id").anyOf([1,2]).modify({imageUrl:"https://example.invalid/photo-1544923246-77307dd654cb"});
  const audit = await auditWardrobeRecords(false);
  expect(audit.genuine).toHaveLength(5);
  expect(audit.duplicateSamples.map(x => x.id)).toEqual([2]);
  expect(audit.mislabeledImageSamples).toHaveLength(2);
  expect(JSON.stringify(audit)).not.toMatch(/data:image|example.invalid/);
});
