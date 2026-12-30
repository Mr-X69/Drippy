import { readWardrobeMetadata } from "@/lib/wardrobe-index";
import { db, setFullPlanOutfit, type DayOfWeek, type PlanSlot } from "./db";
import { generateDeterministicOutfit, type OutfitOccasion, type RecommendationMode } from "./outfit-engine";
import type { DailyForecast } from "./weather";
import type { Activity } from "./outfit-engine";

const week: DayOfWeek[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export function isPlanLocked(slot?: PlanSlot) {
  return Boolean(slot?.itemIds.length && slot.isLocked !== false);
}

export function defaultOccasion(day: DayOfWeek): OutfitOccasion {
  return day === "Sat" || day === "Sun" ? "casual" : "college";
}

export async function togglePlanLock(day: DayOfWeek) {
  await db.transaction("rw", db.planned_slots, async () => {
    const slot = await db.planned_slots.where({ day, track: "campus" }).first();
    if (slot?.id && slot.itemIds.length) {
      await db.planned_slots.update(slot.id, { isLocked: !isPlanLocked(slot) });
    }
  });
}

const coreIds = (slot: PlanSlot) => [slot.topId, slot.bottomId, slot.onePieceId, slot.footwearId]
  .filter((id): id is number => id !== undefined);
const signature = (ids: number[]) => ids.slice().sort((a,b) => a-b).join(",");

export async function curatePlanner(forecasts: Partial<Record<DayOfWeek,DailyForecast>> | null, selectedDay?: DayOfWeek, mode: RecommendationMode = "everyday",
  activities: Partial<Record<DayOfWeek,Activity>> = {}) {
  return db.transaction("rw", db.wardrobe_items, db.planned_slots, async () => {
    const inventory = await readWardrobeMetadata();
    const slots = (await db.planned_slots.toArray()).filter(slot => slot.track === "campus");
    const history = slots
      .filter(slot => selectedDay ? slot.day !== selectedDay : isPlanLocked(slot) || slot.isRestDay || slot.occasion === "rest")
      .map(coreIds).filter(ids => ids.length);
    const result = { saved: 0, repeated: 0, unavailable: 0, protected: 0, error: "" };
    for (const day of selectedDay ? [selectedDay] : week) {
      const slot = slots.find(value => value.day === day);
      if (slot?.isRestDay || slot?.occasion === "rest" || isPlanLocked(slot)) {
        result.protected++;
        continue;
      }
      const occasion = (slot?.occasion as OutfitOccasion | undefined) ?? defaultOccasion(day);
      const recommendation = generateDeterministicOutfit({
        inventory, occasion, weather: forecasts?.[day] ?? null, mode, previousOutfits: history,
        avoidRepeatCore: true, compareWeeklyLooks: true, activity:activities[day],
        replaceOutfit: selectedDay && slot ? coreIds(slot) : undefined,
      });
      const fit = recommendation.outfit;
      if (!fit) {
        result.unavailable++;
        result.error = recommendation.error ?? "No compatible outfit.";
        if (slot?.itemIds.length) history.push(coreIds(slot));
        continue;
      }
      const ids = fit.pieces.filter(p => p.role !== "outerwear" && p.role !== "accessory").map(p => p.item.id!);
      if (history.some(prior => signature(prior) === signature(ids))) result.repeated++;
      history.push(ids);
      await setFullPlanOutfit(day, "campus", fit.top?.id, fit.bottom?.id, fit.footwear?.id, fit.harmonyScore, fit.reasoning, {
        occasion, onePieceId: fit.onePiece?.id, outerwearId: fit.outerwear?.id, accessoryId: fit.accessory?.id, isLocked: false,
      });
      result.saved++;
    }
    return result;
  });
}
