import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { db, INITIAL_GARMENTS, setDayOccasion, setDayRestStatus, setPlanSlotPiece } from "@/lib/db";
import { curatePlanner, togglePlanLock } from "@/lib/weekly-planner";

beforeEach(async () => {
  await db.delete();
  await db.open();
  await db.wardrobe_items.bulkAdd(["tops","tops","bottoms","bottoms","shoes","shoes"].map((category, i) => ({
    ...INITIAL_GARMENTS[0], id: i + 1, category, color: i % 2 ? "#222222" : "#FFFFFF",
    subCategory: undefined, tags: [], laundryStatus: "clean",
  })));
});
const plan = () => db.planned_slots.toArray();

it("chooses seven unique, valid outfits deterministically from eight combinations", async () => {
  expect(await curatePlanner(null)).toMatchObject({ saved: 7, repeated: 0 });
  const initial = (await plan()).map(slot => slot.itemIds);
  expect(new Set(initial.map(ids => ids.join(","))).size).toBe(7);
  await curatePlanner(null);
  expect((await plan()).map(slot => slot.itemIds)).toEqual(initial);
});

it("keeps manual edits while weekly planning and regenerates only the chosen unlocked day", async () => {
  await setPlanSlotPiece("Mon", "campus", "tops", 2);
  const [manual] = await plan();
  await curatePlanner(null);
  expect((await plan())[0]).toEqual(manual);
  const before = await plan();
  expect(await curatePlanner(null, "Wed")).toMatchObject({ saved: 1 });
  expect((await plan()).filter(slot => slot.day !== "Wed")).toEqual(before.filter(slot => slot.day !== "Wed"));
  await togglePlanLock("Wed");
  expect(await curatePlanner(null, "Wed")).toMatchObject({ saved: 0, protected: 1 });
});

it("reports unavoidable repetition and ignores garments in laundry", async () => {
  await db.wardrobe_items.bulkUpdate([2, 4, 6].map(key => ({ key, changes: { laundryStatus: "in_wash" as const } })));
  expect(await curatePlanner(null)).toMatchObject({ saved: 7, repeated: 6 });
  expect((await plan()).every(slot => slot.itemIds.join(",") === "1,3,5")).toBe(true);
});

it("keeps the original occasion and permits manual edits throughout a rest day", async () => {
  await setDayOccasion("Mon", "campus", "dinner");
  await setPlanSlotPiece("Mon", "campus", "tops", 1);
  await setDayRestStatus("Mon", "campus", true);
  expect((await plan())[0]).toMatchObject({ occasion: "dinner", isRestDay: true, itemIds: [1] });
  await setPlanSlotPiece("Mon", "campus", "bottoms", 3);
  expect(await curatePlanner(null, "Mon")).toMatchObject({ saved: 0, protected: 1 });
  db.close();
  await db.open();
  await setDayRestStatus("Mon", "campus", false);
  expect((await plan())[0]).toMatchObject({ occasion: "dinner", isRestDay: false, itemIds: [1, 3] });
});

it("applies each weekday forecast and scores unforecast days without weather", async () => {
  const forecast = {
    date:"2026-03-11", minTemperature:6, maxTemperature:12, weatherCode:63,
    category:"rain" as const, condition:"Moderate Rain", precipitationProbability:90, rainfall:6, windSpeed:35,
  };
  await db.wardrobe_items.add({...INITIAL_GARMENTS[0],id:10,category:"outerwear",
    name:"Waterproof windbreaker",subCategory:undefined, tags:[],season:[],color:"Black",favorite:false});
  await curatePlanner({Wed:forecast, Thu:{...forecast,date:"2026-03-12",minTemperature:21,maxTemperature:33,
    category:"clear",weatherCode:0,condition:"Clear Sky",rainfall:0,windSpeed:5,precipitationProbability:0}});
  const slots = await plan();
  const wed = slots.find(slot => slot.day === "Wed");
  expect(wed).toMatchObject({outerwearId:10});
  expect(wed?.reasoning).toContain("rain protection");
  expect(slots.find(slot => slot.day === "Thu")?.reasoning).toContain("33°C");
  expect(slots.find(slot => slot.day === "Mon")?.reasoning).toContain("Weather suitability is unverified");
});
