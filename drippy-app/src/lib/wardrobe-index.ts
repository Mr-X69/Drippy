import { db, type WardrobeItem } from "./db";

// Read-only Home projection. Never use these rows for edits or backups.
// An explicit transaction gives a consistent snapshot and avoids Dexie's
// live-query result cache retaining each batch of original image strings.
export function readWardrobeIndex(): Promise<WardrobeItem[]> {
  const table = db.wardrobe_items;
  return db.transaction("r", table, async () => {
    const items: WardrobeItem[] = [];
    const limit = 32;
    let last: number | undefined;
    for (;;) {
      const range = last === undefined ? table.toCollection() : table.where(":id").above(last);
      const rows: WardrobeItem[] = await range.limit(limit).toArray();
      for (const row of rows) items.push({ ...row, imageUrl: "" });
      if (rows.length < limit) break;
      last = rows[rows.length - 1].id!;
    }
    // Match reverse().sortBy("createdAt"), including primary-key order for ties.
    return items.sort((a, b) => b.createdAt - a.createdAt || b.id! - a.id!);
  });
}
