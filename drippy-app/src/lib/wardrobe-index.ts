import { db, visitWardrobe, type WardrobeItem } from "./db";

// Read-only projections. Never use for edits, image classification or backup.
const metadata = (row: WardrobeItem): WardrobeItem => ({ ...row, imageUrl: "" });

export async function readWardrobeMetadata() {
  const items: WardrobeItem[] = [];
  await visitWardrobe(row => items.push(metadata(row)));
  return items; // Primary-key order for Style Lab and curation.
}

export async function readWardrobeIndex() {
  const items = await readWardrobeMetadata();
  return items.sort((a, b) => b.createdAt - a.createdAt || b.id! - a.id!);
}

// The weekly status indicators need only assigned garments, including
// legacy roles missing from itemIds. No inventory scan for an empty week.
export function readPlannerSnapshot() {
  return db.transaction("r", db.planned_slots, db.wardrobe_items, async () => {
    const slots = await db.planned_slots.toArray();
    const ids = new Set<number>();
    for (const slot of slots) {
      for (const id of [slot.topId, slot.bottomId, slot.onePieceId, slot.footwearId, slot.outerwearId]) {
        if (id !== undefined) ids.add(id);
      }
    }
    const rows = ids.size ? await db.wardrobe_items.bulkGet([...ids]) : [];
    return { slots, items: rows.flatMap(row => row ? [metadata(row)] : []) };
  });
}

export function readPickerMetadata(role: string) {
  return db.transaction("r", db.wardrobe_items, async () => {
    const categories = role === "one_piece" ? ["one-piece", "dresses", "one_piece", "dress"] : [role];
    const keys = await db.wardrobe_items.where("category").anyOfIgnoreCase(categories).primaryKeys();
    keys.sort((a, b) => a - b);
    const items: WardrobeItem[] = [];
    for (let offset = 0; offset < keys.length; offset += 32) {
      const rows = await db.wardrobe_items.bulkGet(keys.slice(offset, offset + 32));
      for (const row of rows) {
        if (row && row.laundryStatus !== "in_wash" && !("inLaundry" in row && row.inLaundry === true)) {
          items.push(metadata(row));
        }
      }
    }
    return items;
  });
}
