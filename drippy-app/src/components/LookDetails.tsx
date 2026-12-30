import GarmentImage from "./GarmentImage";
import { describeColor, metallicFinish } from "@/lib/colors";
import { normalizeCategoryToRole, type RecommendationMode } from "@/lib/outfit-engine";
import { isWearable } from "@/lib/saved-looks";
import type { WardrobeItem } from "@/lib/db";

export const lookControl = "min-h-10 rounded-xl border border-[#d2ccbf] bg-white px-3 py-2 text-sm text-[#292b24] hover:bg-[#edf0df]";

export function lookReasoning(explanation?: string, partial?: string) {
  if (!explanation) return "No recommendation explanation was saved.";
  return partial && explanation.endsWith(partial) ? explanation.slice(0, -partial.length).trimEnd() : explanation;
}

export function GarmentPhoto({item}: {item: WardrobeItem}) {
  return <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-[#eae5db]">
    <GarmentImage item={item} />
  </div>;
}

export function LookDetails({items, missing = 0, mode, occasion, explanation, weather, partial, children}: {
  items: WardrobeItem[]; missing?: number; mode?: RecommendationMode; occasion?: string;
  explanation?: string; weather?: string; partial?: string; children?: (item: WardrobeItem) => React.ReactNode;
}) {
  const roles = new Set(items.filter(isWearable).map(item => normalizeCategoryToRole(item.category,item.subCategory)));
  const hasBase = roles.has("one_piece") ? !roles.has("top") && !roles.has("bottom") : roles.has("top") && roles.has("bottom");
  const unavailable = missing || items.some(item => !isWearable(item));
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
      {mode && <span className="font-medium capitalize">{mode}</span>}
      {occasion && <span className="capitalize">{occasion.replaceAll("_"," ")}</span>}
      <span>{partial ? "Partial outfit" : !unavailable && hasBase && roles.has("footwear") && roles.size === items.length ? "Complete outfit" : "Incomplete outfit"}</span>
    </div>
    {weather && <p className="text-sm">{weather}</p>}
    {partial && <p className="text-sm">{partial}</p>}
    <ul className={items.length === 3 ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
      {items.map(item => {
        const color = describeColor(item.color);
        const labels = [item.color,item.secondaryColor].map(value => {
          const shade = describeColor(value);
          return shade?.name ?? (metallicFinish(value) ? value + " (finish)" : undefined);
        }).filter(Boolean);
        return <li key={item.id} className="min-w-0 space-y-1 rounded-xl bg-white p-2 text-sm">
          <GarmentPhoto item={item} />
          <p className="break-words font-medium">{item.name}</p>
          <p className="text-xs capitalize text-[#625d52]">{item.category.replaceAll("_"," ")}</p>
          {labels.length > 0 && <p className="flex min-w-0 items-center gap-1 break-words text-xs">
            {color && <span aria-hidden className="size-3 rounded-full border border-stone-300" style={{backgroundColor:color.hex}} />}
            {labels.join(" / ")}
          </p>}
          {!isWearable(item) && <p className="text-xs font-semibold text-[#865141]">Unavailable · In laundry</p>}
          {children?.(item)}
        </li>;
      })}
    </ul>
    {missing > 0 && <p className="rounded-lg bg-[#ede4d8] p-2 text-sm">{missing} {missing === 1 ? "garment is" : "garments are"} no longer in your wardrobe.</p>}
    <p className="text-sm text-[#4c493f]">{lookReasoning(explanation, partial)}</p>
  </div>;
}
