import "fake-indexeddb/auto";
import { beforeEach, expect, it } from "vitest";
import { db, setDayRestStatus, setFullPlanOutfit, type WardrobeItem } from "@/lib/db";
import { generateDeterministicOutfit as generate } from "@/lib/outfit-engine";
import { curatePlanner } from "@/lib/weekly-planner";
import { visualEvidence } from "@/lib/visual-styling";

function make(category:string, name:string, attrs:Partial<WardrobeItem>={}): WardrobeItem {
  return {category,name,color:category==="tops"?"White":"Black",imageUrl:"",tags:[],season:[],
    favorite:false,createdAt:0,...attrs};
}
const tee = make("tops","Tee");
const pants = make("bottoms","Jeans");
const shoes = make("shoes","Sneakers");
const numbered = (...rows:WardrobeItem[]) => rows.map((p,i)=>({...p,id:i+1}));
beforeEach(async()=>{
  await db.wardrobe_items.clear();
  await db.planned_slots.clear();
});

it("keeps missing scale, volume and surface unknown even with a named material",()=>{
  const unknown = visualEvidence({...tee,pattern:"stripes"},"top","cotton tee");
  expect(unknown.print?.scale).toBeUndefined();
  expect(unknown.cut).toBeUndefined();
  expect(unknown.surface).toBeUndefined();
  expect(unknown.material).toBe("cotton");
  const fit = generate({inventory:numbered(tee,pants,shoes)}).outfit!;
  expect(fit.breakdown).toMatchObject({patternPenalty:0,textureScore:0,silhouetteScore:0});
  expect(fit.reasoning).not.toMatch(/pattern|motif|fitted|texture/i);
});

it.each(["everyday","creative"] as const)("bounds print costs without banning locked mixes in %s", mode=>{
  for (const style of ["slim","oversized"]) {
    const inventory = numbered(...[tee,pants,shoes,make("outerwear","Jacket"),make("accessories","Bag")]
      .map(p=>({...p,pattern:"large dense graphic",style})));
    const fit = generate({inventory,mode,requiredItemIds:[1,2,3,4,5]}).outfit!;
    expect(fit.pieces).toHaveLength(5);
    expect(fit.breakdown.patternPenalty).toBeLessThanOrEqual(12);
    expect(fit.breakdown.patternPenalty).toBeGreaterThan(0);
  }
});

it("maintains weather priority even for competing prints and repeated IDs",()=>{
  const inventory = numbered({...tee,pattern:"large floral"},{...pants,pattern:"broad stripes"},
    make("shoes","Waterproof boots",{pattern:"bold graphic"}),make("shoes","Suede shoes",{favorite:true}));
  const result = generate({inventory,previousOutfits:[[1,2,3]],weather:{date:"2026-06-01",minTemperature:17,
    maxTemperature:19,category:"rain",condition:"Rain",precipitationProbability:95,rainfall:8,windSpeed:4,weatherCode:61}});
  expect(result.outfit?.footwear?.id).toBe(3);
});

it("changes the preferred scale relationship across modes with identical colour and function",()=>{
  const inventory = numbered({...tee,pattern:"large floral"},{...pants,pattern:"fine pinstripes"},
    {...pants,pattern:"solid"},shoes);
  expect(generate({inventory}).outfit?.bottom?.id).toBe(3);
  expect(generate({inventory,mode:"creative"}).outfit?.bottom?.id).toBe(2);
});

it.each([{style:"fitted"},{style:"corduroy"},{pattern:"stripes"},{color:"#D4E9FF"}])(
  "prefers a visible change over a duplicate on Friday (%o)",async change=>{
    await db.wardrobe_items.bulkAdd(numbered(tee,pants,shoes,{...tee,color:"#FEFEFE"},
      {...tee,name:"Z tee",...change},{...tee,style:"cropped",laundryStatus:"in_wash"}));
    await setFullPlanOutfit("Mon","campus",1,2,3);
    await setDayRestStatus("Tue","campus",true);
    const others = () => db.planned_slots.filter(s=>s.day!=="Fri").toArray();
    const before = await others();
    await curatePlanner(null,"Fri");
    expect(await others()).toEqual(before);
    expect((await db.planned_slots.where({day:"Fri"}).first())?.topId).toBe(5);
  });

it("rotates visually distinct bases before recycling identical copies",async()=>{
  await db.wardrobe_items.bulkAdd(numbered(tee,pants,shoes,tee,{...tee,name:"Printed tee",pattern:"fine stripes"},
    {...pants,name:"Ribbed trousers",style:"ribbed"}));
  const result = await curatePlanner(null);
  expect(result.saved).toBe(7);
  const week = await db.planned_slots.toArray();
  const visible = week.map(s=>[s.topId===5,s.bottomId].join());
  expect(new Set(visible.slice(0,4)).size).toBe(4);
});

it("accepts honest repetition in a limited wardrobe",async()=>{
  await db.wardrobe_items.bulkAdd(numbered(tee,pants,shoes));
  expect(await curatePlanner(null)).toMatchObject({saved:7,repeated:6});
});

it("regenerates the requested day when the unused core has a familiar base",async()=>{
  const pairs = [tee,pants,shoes].flatMap(p => ["#FFFFFF","#222222"].map(color => ({...p,color})));
  await db.wardrobe_items.bulkAdd(numbered(...pairs));
  await curatePlanner(null);
  const monday = () => db.planned_slots.where({day:"Mon"}).first();
  const before = await monday();
  await curatePlanner(null,"Mon","creative");
  expect((await monday())!.itemIds).not.toEqual(before!.itemIds);
});

it("keeps a distinct cut in contention beyond eight same-colour tees",async()=>{
  const copies = Array.from({length:12},()=>tee);
  await db.wardrobe_items.bulkAdd(numbered(tee,pants,shoes,...copies,{...tee,name:"Z tee",style:"boxy"}));
  await setFullPlanOutfit("Mon","campus",1,2,3);
  await curatePlanner(null,"Fri");
  expect((await db.planned_slots.where({day:"Fri"}).first())?.topId).toBe(16);
});

it("does not introduce a competing dominant print just for a fresh ID",async()=>{
  await db.wardrobe_items.bulkAdd(numbered({...tee,pattern:"broad stripes"},pants,shoes,
    {...pants,pattern:"large checks",favorite:true}));
  await setFullPlanOutfit("Mon","campus",1,2,3);
  await curatePlanner(null,"Fri", "creative");
  expect((await db.planned_slots.where({day:"Fri"}).first())?.bottomId).toBe(2);
});
