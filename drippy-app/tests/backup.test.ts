import "fake-indexeddb/auto";
import { beforeEach, expect, it, vi } from "vitest";
import { db, INITIAL_GARMENTS, saveLook, setFullPlanOutfit } from "@/lib/db";
import { exportBackup, exportBackupBlob, restoreBackup } from "@/lib/backup";

beforeEach(async () => {
  await db.delete();
  await db.open();
  const photo = "data:image/png;base64,AA==";
  await db.wardrobe_items.bulkAdd(["tops", "bottoms"].map((category, index) =>
    ({ ...INITIAL_GARMENTS[0], id: index + 1, category, imageUrl: photo })));
  await saveLook({ name: "Synthetic look", itemIds: [1, 2], tags: [], season: [], favorite: false, createdAt: 1 });
  await setFullPlanOutfit("Mon", "campus", 1, 2);
});

it("exports and restores photos, looks and planner assignments", async () => {
  const backup = await exportBackup();
  await db.wardrobe_items.update(1, { name: "Edited after backup" });
  await restoreBackup(JSON.parse(JSON.stringify(backup)));
  expect(await exportBackup()).toEqual(backup);
});

it("rejects category mismatches before replacing the current wardrobe", async () => {
  const before = await exportBackup();
  const invalid = structuredClone(before);
  Object.assign(invalid.slots[0], { topId: 2, bottomId: 1 });
  await expect(restoreBackup(invalid)).rejects.toThrow(/category/);
  expect(await exportBackup()).toEqual(before);
});

it("rolls back replacement if an insert fails after tables have been cleared", async () => {
  const before = await exportBackup();
  const add = vi.spyOn(db.planned_slots, "bulkAdd").mockRejectedValueOnce(new Error("Disk failure"));
  try {
    await expect(restoreBackup(before)).rejects.toThrow("Disk failure");
    expect(await exportBackup()).toEqual(before);
  } finally {
    add.mockRestore();
  }
});

it("round trips every image and reference through the version 1 download across batches", async () => {
  await db.wardrobe_items.bulkAdd(Array.from({length: 2000}, (_, i) => ({
    ...INITIAL_GARMENTS[0], id: i + 3, name: "Piece " + i + " 🧥",
    imageUrl: "data:image/jpeg;base64," + "a".repeat(4096) + "#" + i,
  })));
  const expected = await exportBackup();
  const download = await exportBackupBlob();
  expect(download.type).toBe("application/json");
  const parsed = JSON.parse(await download.text());
  expect(parsed).toEqual(expected);
  await restoreBackup(parsed);
  expect(await exportBackup()).toEqual(expected);
});
