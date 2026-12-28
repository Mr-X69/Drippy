import { db, setFullPlanOutfit, type DayOfWeek, type Outfit, type WardrobeItem } from "./db";
import { normalizeCategoryToRole, validateOutfitAgainstInventory, type CuratedOutfit, type OutfitOccasion, type RecommendationMode } from "./outfit-engine";

export function lookMode(look: Outfit): RecommendationMode | undefined {
  if (look.tags.includes("creative")) return "creative";
  if (look.tags.includes("everyday")) return "everyday";
}

export function isWearable(item: WardrobeItem) {
  return item.laundryStatus !== "in_wash" && !(item as WardrobeItem & {inLaundry?: boolean}).inLaundry;
}

export function savedLookDraft(fit: CuratedOutfit, mode: RecommendationMode, weatherSummary?: string): Omit<Outfit,"id"> {
  return {
    name: fit.pieces.map(p => p.item.name).join(" + "),
    description:fit.reasoning,
    weatherSummary,
    itemIds:fit.pieces.map(p => p.item.id!),
    tags:[mode], occasion:fit.occasion, season:[], favorite:false, createdAt:Date.now(),
  };
}

const roleKeys = {top:"topId",bottom:"bottomId",footwear:"footwearId",one_piece:"onePieceId",outerwear:"outerwearId",accessory:"accessoryId"} as const;

export async function reuseSavedLook(id: number, day: DayOfWeek, replace = false) {
  return db.transaction("rw",db.outfits,db.wardrobe_items,db.planned_slots,async () => {
    const look = await db.outfits.get(id);
    if (!look) throw new Error("This saved look was deleted.");
    const items = await db.wardrobe_items.bulkGet(look.itemIds);
    const roles: Partial<Record<typeof roleKeys[keyof typeof roleKeys],number>> = {};
    if (look.removedItemCount || items.some(item => !item || !isWearable(item))) {
      throw new Error("Edit this look to replace unavailable garments before planning it.");
    }
    for (const item of items) {
      const role = normalizeCategoryToRole(item!.category,item!.subCategory);
      if (role === "unknown" || roles[roleKeys[role]] !== undefined) throw new Error("This look has conflicting garment roles.");
      roles[roleKeys[role]] = item!.id!;
    }
    const validation = validateOutfitAgainstInventory({...roles,isPartial:roles.footwearId === undefined},
      items.filter(item => item !== undefined),look.occasion as OutfitOccasion | undefined);
    if (!validation.isValid) throw new Error(validation.error);
    const existing = await db.planned_slots.where({day,track:"campus"}).first();
    if (existing?.itemIds.length && !replace) return "occupied";
    await setFullPlanOutfit(day,"campus",roles.topId,roles.bottomId,roles.footwearId,undefined,look.description,{
      onePieceId:roles.onePieceId,outerwearId:roles.outerwearId,accessoryId:roles.accessoryId,occasion:look.occasion,
    });
    return "saved";
  });
}
