import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { db } from "@/lib/db";
import { readWardrobeIndex } from "@/lib/wardrobe-index";

it("projects a large wardrobe without retaining photos or changing the source records", async () => {
  const rows = Array.from({length: 2000}, (_, i) => ({
    id: i * 3 + 1, createdAt: i % 43, name: "Test " + i, category: "tops",
    tags: ["summer"], season: [], favorite: i % 2 === 0, color: "blue",
    imageUrl: i % 2 ? "data:image/jpeg;base64," + "a".repeat(4096) : "https://example.invalid/" + i,
  }));
  await db.wardrobe_items.bulkAdd(rows);
  const original = await db.wardrobe_items.reverse().sortBy("createdAt");
  const index = await readWardrobeIndex();
  expect(index).toEqual(original.map(item => ({ ...item, imageUrl: "" })));
  expect(await db.wardrobe_items.toArray()).toEqual(rows);
});
