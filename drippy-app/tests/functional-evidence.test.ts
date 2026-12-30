import "fake-indexeddb/auto";
import { expect,it } from "vitest";
import { db,setPlanSlotPiece,setDayRestStatus,type WardrobeItem } from "@/lib/db";
import { describeColor,metallicFinish } from "@/lib/colors";
import { generateDeterministicOutfit as generate,validateOutfitAgainstInventory,getGarmentFormality as classify,
  evaluateWeatherSuitability,normalizeCategoryToRole,type Activity } from "@/lib/outfit-engine";
import { curatePlanner } from "@/lib/weekly-planner";
import { restoreDailySelection } from "@/lib/daily-look";
import { evaluateScenarios,diagnostics,sparseChecks } from "../scripts/fashion-evaluation/cases.mjs";

const item=(id:number,category:string,name:string,extra:Partial<WardrobeItem>={}):WardrobeItem=>
  ({id,category,name,color:"White",tags:[],imageUrl:"",createdAt:id,season:[],favorite:false,...extra});
const base=[item(1,"tops","Tee"),item(2,"bottoms","Jeans")];
const office=[item(1,"tops","Poplin office shirt"),item(2,"bottoms","Winter trousers")];
const gym=[item(1,"tops","Training singlet"),item(2,"bottoms","Running shorts")];
const sandals=item(3,"shoes","Kolhapuri sandals");
const trail=item(4,"shoes","Waterproof trail boots");
const temp=(low:number,high=low)=>({date:"2026-11-04",minTemperature:low,maxTemperature:high,
  category:"clear" as const,condition:"Clear",rainfall:0,precipitationProbability:0,weatherCode:0,windSpeed:5});

for(const mode of ["everyday","creative"] as const) {
  it.each([{name:"Bath slippers"},{subCategory:"shower slides"},{style:"Pool slides"},{tags:["flip-flops","gym"]},
    {name:"Lifestyle sneakers"}])("rejects contradictory training evidence in "+mode+" %o", details=>{
    const shoe=item(3,"shoes","Gym shoes",{tags:["gym"],formality:"activewear",...details});
    const r=generate({inventory:[...gym,shoe],occasion:"gym",mode});
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/footwear/);
  });
  it.each(["Training shoes","Running shoes","Weightlifting shoes"])("accepts %s in "+mode,name=>{
    const inventory=[...gym,item(3,"shoes",name)];
    expect(generate({inventory,mode,occasion:"gym",activity:{footwear:"athletic"}}).outfit?.footwear?.id).toBe(3);
  });
  it("rejects leisure footwear despite formal labels in "+mode,()=>{
    const inventory=[...office,item(3,"shoes","Beach thongs",{style:"formal",tags:["business"],formality:"formal"})];
    expect(generate({inventory,mode,occasion:"formal"})).toMatchObject({isPartial:true,missingReason:"incompatible"});
    expect(validateOutfitAgainstInventory({topId:1,bottomId:2,footwearId:3},inventory,"formal").isValid).toBe(false);
  });
  it("keeps traditional sandals for unrestricted contexts in "+mode,()=>{
    const inventory=[...base,sandals];
    expect(generate({inventory,mode}).outfit?.footwear?.id).toBe(3);
    expect(generate({inventory,mode,activity:{footwear:"closed"}}).isPartial).toBe(true);
    expect(generate({inventory,mode,activity:{footwear:"walking"},anchorItemId:3}).success).toBe(false);
  });
  it.each(["walking","waterproof","closed"] as const)("enforces %s before variety in "+mode,footwear=>{
    const inventory=[...base,sandals,trail];
    expect(generate({inventory,mode,activity:{footwear},previousOutfits:[[1,2,4]]}).outfit?.footwear?.id).toBe(4);
    expect(restoreDailySelection(inventory,mode,null,{ids:[1,2,3],locked:[]},{footwear})).toBeUndefined();
  });
}

it.each(["Water resistant boots","Non-waterproof shoes","Pair 01"])("does not certify %s as waterproof",name=>{
  expect(generate({inventory:[...base,item(3,"shoes",name)],activity:{footwear:"waterproof"}}).isPartial).toBe(true);
});
it.each(["Indigo","ivory","maroon","Tan","Grey","gray","teal","Orange","Purple","Blue","pista","Rani pink","kesari"])("resolves %s as approximate",name=>{
  expect(describeColor(name)?.approximate).toBe(true);
});
it("keeps shades, ambiguous labels and metallic finishes distinct",()=>{
  expect(describeColor("dark teal")?.hex).not.toBe(describeColor("light teal")?.hex);
  expect(describeColor("grey")?.hex).toBe(describeColor("gray")?.hex);
  expect(describeColor("heather gray")?.hex).toBe(describeColor("Heather Grey")?.hex);
  expect(describeColor("blue or green")).toBeNull();
  expect(metallicFinish("Gold")).toBe("gold");
  expect(describeColor("metallic gold")).toBeNull();
  expect(describeColor("golden yellow")).not.toBeNull();
});
it("retains both colour fields without scoring a metallic finish as a flat colour",()=>{
  const shirt={...base[0],color:"Gold",secondaryColor:"Teal"};
  const fit=generate({inventory:[shirt,base[1],trail]}).outfit!;
  expect(fit.top).toMatchObject({color:"Gold",secondaryColor:"Teal"});
  expect(fit.breakdown.colorScore).toBeGreaterThan(0);
});
it("recovers both sparse formal probes while unknown evidence stays unknown",()=>{
  expect(sparseChecks().map(s=>s.success)).toEqual([true,true]);
  expect(classify(item(1,"tops","Kurta"))).toBeUndefined();
  expect(classify(item(1,"tops","Everyday kurti"))).toBeUndefined();
  expect(classify(item(1,"tops","Festive silk kurta",{formality:"casual"}))).toBe("casual");
  expect(classify(item(1,"tops","Unlabelled"))).toBeUndefined();
});
it.each([["Kurti","top"],["Patiala salwar","bottom"],["Churidar","bottom"],["Dhoti pants","bottom"],
  ["Nehru jacket","outerwear"],["Dupatta","accessory"],["Juttis","footwear"]])("recognises %s", (label,role)=>{
  expect(normalizeCategoryToRole("other",label)).toBe(role);
});
it("supports traditional separates without requiring a Western suit",()=>{
  const inventory=[item(1,"tops","Wedding kurta"),item(2,"bottoms","Churidar"),item(3,"shoes","Juttis")];
  expect(generate({inventory,occasion:"formal"}).outfit?.footwear?.id).toBe(3);
});
it("winter trousers alone cannot establish upper warmth",()=>{
  const inventory=[...office,trail,item(5,"outerwear","Cardigan")];
  expect(generate({inventory,occasion:"work",weather:temp(6)}).outfit?.outerwear?.id).toBe(5);
  expect(evaluateWeatherSuitability(office,temp(6)).reasoning).toContain("unverified");
  expect(generate({inventory,weather:temp(6),activity:{exposure:"indoor"}}).outfit?.outerwear).toBeUndefined();
});
it("recognises a warm upper layer without requiring a jacket",()=>{
  const inventory=[item(1,"tops","Warm sweater"),base[1],trail,item(5,"outerwear","Jacket")];
  expect(generate({inventory,weather:temp(8)}).outfit?.outerwear).toBeUndefined();
  expect(generate({inventory,weather:temp(8),activity:{exposure:"outdoor"}}).outfit?.outerwear?.id).toBe(5);
});
it("distinguishes exposed sleeves, heat, rain and transitional forecasts",()=>{
  const light=[item(1,"tops","Lightweight short sleeve top")],warm=[item(1,"tops","Thermal fleece")];
  expect(evaluateWeatherSuitability(light,temp(34)).score).toBeGreaterThan(evaluateWeatherSuitability(warm,temp(34)).score);
  expect(evaluateWeatherSuitability(light,temp(9)).score).toBeLessThan(evaluateWeatherSuitability(warm,temp(9)).score);
  expect(evaluateWeatherSuitability(office,temp(12,28)).reasoning).toMatch(/12°C/);
  expect(evaluateWeatherSuitability([trail],{...temp(20),rainfall:8}).reasoning).toMatch(/rain protection/);
});
it("keeps restrictions day-specific and honours manual locks, laundry and Rest Days",async()=>{
  await db.wardrobe_items.bulkAdd([...base,sandals,trail,{...trail,id:5,laundryStatus:"in_wash"}]);
  await setPlanSlotPiece("Mon","campus","shoes",3);
  await setDayRestStatus("Tue","campus",true);
  const rule: Activity={footwear:"waterproof"};
  await curatePlanner(null,undefined,"creative",{Mon:rule,Tue:rule,Wed:rule});
  const read=(day:string)=>db.planned_slots.where({day,track:"campus"}).first();
  expect((await read("Mon"))?.footwearId).toBe(3);
  expect((await read("Tue"))?.isRestDay).toBe(true);
  expect((await read("Wed"))?.footwearId).toBe(4);
});
it("accounts for all original briefs, including honest refusals",()=>{
  const all=evaluateScenarios();
  expect(all).toHaveLength(84);
  expect(all.filter(s=>s.design==="refused").map(s=>s.id)).toEqual(["F048"]);
  expect(diagnostics(all).flatMap((c:{violations:string[]})=>c.violations)).toEqual([]);
});
