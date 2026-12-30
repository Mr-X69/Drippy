import type { WardrobeItem } from "./db";
import { generateDeterministicOutfit } from "./outfit-engine";
import type { OutfitWeather } from "./weather";
import type { Activity, RecommendationMode } from "./outfit-engine";

export interface DailySelection {
  ids: number[];
  locked: number[];
}

export function dailyStorageKey(date: string, mode: RecommendationMode) {
  return "drippy_daily_look:" + date + ":" + mode;
}

export function readDailySelection(storage: Pick<Storage,"getItem">, key: string): DailySelection | undefined {
  try {
    const selection = JSON.parse(storage.getItem(key) ?? "null");
    const valid = (ids: unknown): ids is number[] => Array.isArray(ids) && ids.length <= 6 &&
      ids.every(id => Number.isSafeInteger(id) && id > 0) && new Set(ids).size === ids.length;
    if (selection && valid(selection.ids) && valid(selection.locked) &&
        selection.locked.every((id: number) => selection.ids.includes(id))) return selection;
  } catch { /* A corrupt or inaccessible preference can be recalculated. */ }
}

export function restoreDailySelection(inventory: WardrobeItem[], mode: RecommendationMode, weather: OutfitWeather | null,
  selection: DailySelection, activity?: Activity) {
  const ids = new Set(selection.ids);
  return generateDeterministicOutfit({
    inventory:inventory.filter(piece => ids.has(piece.id!)), requiredItemIds:selection.ids, mode, weather,activity,
  }).outfit;
}
