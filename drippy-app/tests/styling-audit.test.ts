import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { db, setDayRestStatus, setPlanSlotPiece, type WardrobeItem } from "@/lib/db";
import { generateDeterministicOutfit as generate } from "@/lib/outfit-engine";
import { curatePlanner } from "@/lib/weekly-planner";
import type { DailyForecast } from "@/lib/weather";

// Editorial probes. Report misses rather than making today's rankings golden tests.
// Only inventory integrity and the validity of the experiment are assertions.
type Options = Omit<Parameters<typeof generate>[0], "inventory">;
const piece = (category: string, name: string, color: string, extra: Partial<WardrobeItem> = {}): WardrobeItem =>
  ({name, category, color, tags: [], season: [], favorite: false, createdAt: 1, imageUrl: "", ...extra});
const numbered = (rows: WardrobeItem[]) => rows.map((row,i) => ({...row,id:i+1}));
const white = "#FFFFFF", black = "#151515", navy = "#172846", blue = "#275ED5";
const tee = piece("tops","White tee",white,{subCategory:"T-shirt"});
const jeans = piece("bottoms","Dark jeans",navy,{subCategory:"jeans"});
const trainers = piece("shoes","White sneakers",white,{formality:"casual"});
const shirt = piece("tops","Dress shirt",white,{subCategory:"dress shirt"});
const suit = piece("bottoms","Suit trousers",black,{formality:"formal"});
const oxford = piece("shoes","Oxfords",black,{subCategory:"oxford"});
const tank = piece("tops","Running tank",white,{subCategory:"running tank"});
const shorts = piece("bottoms","Training shorts",black,{tags:["training"]});
const runners = piece("shoes","Running shoes",white,{subCategory:"running shoes"});
const smart = {formality:"smart casual"};
const polo = piece("tops","Polo",white,smart);
const chino = piece("bottoms","Chinos",navy,smart);
const loafer = piece("shoes","Loafers",black,smart);
const slides = piece("shoes","Pool slides",black,{subCategory:"slides"});
const stripe = {...tee,name:"Broad striped tee",pattern:"wide stripes"};
const check = {...jeans,name:"Oversized check pants",pattern:"large checks",favorite:true};
const weather = (low:number, high:number, rain=false, windSpeed=5): DailyForecast => ({
  date:"2026-09-01",minTemperature:low,maxTemperature:high,windSpeed,category:rain?"rain":"clear",
  condition:rain?"Rain":"Clear",weatherCode:rain?61:0,precipitationProbability:rain?90:0,rainfall:rain?7:0,
});
const formal = {occasion:"formal"} as const, gym = {occasion:"gym"} as const;
const rain = {weather:weather(18,21,true)};
const coat = piece("outerwear","Winter overcoat",black,{season:["winter"]});
const shell = piece("outerwear","Waterproof raincoat",navy);
const boots = piece("shoes","Waterproof boots",black);
const suede = piece("shoes","Suede loafers",black);
const linen = piece("tops","Lightweight linen shirt",white);
const dense = piece("tops","Winter sweater",white,{season:["winter"]});
const dress = piece("one-piece","Evening dress",navy,{formality:"formal"});
const blueTop = {...tee,color:blue,name:"Cobalt tee"};
const orange = {...jeans,name:"Orange pants",color:"#FF7800"};
const violet = {...jeans,name:"Violet pants",color:"#7548DA"};
const plain = {...jeans,name:"Plain trousers"};
const fine = {...plain,name:"Fine pinstripe trousers",pattern:"pinstripe"};
const plainShoe = {...trainers,color:black,name:"Black sneakers"};
const formalSet = [shirt,suit,oxford];
const competing = [stripe,check,plain,trainers];
const probes: [string,string,WardrobeItem[],string,Options?][] = [
  // Expected role-ordered IDs, partial IDs, or an explicit refusal. Expectations
  // are about choices among these alternatives, not universal dress codes.
  ["Colour","Neutral anchor over a third competing hue",[blueTop,orange,{...trainers,color:"#00CE54",name:"Green shoes"},trainers],"124",{mode:"creative"}],
  ["Colour","Analogous violet over competing green",[blueTop,violet,{...jeans,color:"#11DD11",name:"Lime pants"},trainers],"124"],
  ["Colour","Tonal blues with white contrast",[blueTop,jeans,trainers],"123"],
  ["Colour","Opposed hues with neutral footwear",[blueTop,orange,trainers],"123",{mode:"creative"}],
  ["Colour","Choose value separation for a dark base",[{...tee,color:black,name:"Black tee"},jeans,plainShoe,trainers],"124"],
  ["Colour","Complementary red and cyan with white support",[{...tee,name:"Red tee",color:"#FF0000"},{...jeans,name:"Cyan pants",color:"#00FFFF"},trainers],"123",{mode:"creative"}],
  ["Colour","Avoid adding lime to a cobalt and orange print",[{...blueTop,secondaryColor:orange.color,pattern:"print"},plain,{...trainers,color:"#88FF00",name:"Lime shoes"},trainers],"124"],
  ["Colour","Choose a quiet neutral base under a vivid top",[blueTop,orange,{...plain,name:"Grey pants",color:"#777777"},trainers],"134"],
  ["Colour","White and charcoal with black footwear",[tee,{...plain,color:"#454545"},plainShoe],"123"],
  ["Garment","Relaxed top with tapered bottom",[{...tee,name:"Oversized tee"},jeans,{...jeans,name:"Tapered jeans"},trainers],"134"],
  ["Garment","Prefer tailored trousers over swim trunks for formal",[shirt,piece("bottoms","Swim trunks",black),suit,oxford],"134",formal],
  ["Garment","Keep gym kit out of tailoring",[tank,suit,oxford],"none",formal],
  ["Garment","Prefer matching streetwear to suit trousers",[{...tee,name:"Hoodie",subCategory:"hoodie"},suit,{...jeans,color:black},trainers],"134"],
  ["Footwear","Formal shoes over unclassified slides",[shirt,suit,slides,oxford],"124",formal],
  ["Footwear","No pool slides for formal",[shirt,suit,slides],"12 partial",formal],
  ["Footwear","Recognised casual shoes excluded",[shirt,suit,trainers],"12 partial",formal],
  ["Footwear","Training shoes over Oxfords",[tank,shorts,oxford,runners],"124",gym],
  ["Footwear","Running shoes described only by name",[tank,shorts,{...runners,subCategory:undefined}],"123",gym],
  ["Pattern","One bold print with solid support",competing,"134"],
  ["Pattern","Avoid competing large prints even in Creative",competing,"134",{mode:"creative"}],
  ["Pattern","Small secondary print preferred over large check",[stripe,check,fine,trainers],"134",{mode:"creative"}],
  ["Pattern","Avoid three dominant prints",[stripe,check,{...trainers,name:"Graphic trainers",pattern:"graphic",favorite:true},trainers],"124"],
  ["Pattern","Use documented texture in Creative",[tee,{...tee,name:"Ribbed tee"},jeans,trainers],"234",{mode:"creative"}],
  ["Occasion","Formal one-piece",[dress,oxford],"12",formal],
  ["Occasion","Work prefers tailored over casual",[tee,polo,chino,loafer],"234",{occasion:"work"}],
  ["Occasion","Smart casual coherent separates",[polo,chino,loafer],"123",{occasion:"smart_casual"}],
  ["Occasion","Dinner should avoid pool slides",[polo,chino,slides,loafer],"124",{occasion:"dinner"}],
  ["Occasion","College tag breaks comparable tie",[tee,{...tee,name:"Campus tee",occasions:["College Casual"]},jeans,trainers],"234",{occasion:"college"}],
  ["Occasion","Outing favours tagged festive dress",[dress,{...dress,name:"Festive dress",occasions:["Fest / Traditional"]},loafer],"23",{occasion:"outing"}],
  ["Occasion","Gym needs functional footwear",[tank,shorts,oxford],"none",gym],
  ["Weather","Heat favours linen",[dense,linen,jeans,trainers],"234",{weather:weather(26,34)}],
  ["Weather","Cold needs the available coat",[polo,chino,loafer,coat],"1234",{weather:weather(1,6)}],
  ["Weather","Rain protection over suede",[polo,chino,suede,boots,shell],"1245",rain],
  ["Weather","Wind coverage",[tee,jeans,trainers,piece("outerwear","Windbreaker",navy)],"1234",{weather:weather(18,21,false,42)}],
  ["Coherence","Reject formal beachwear despite neutral colours",[shirt,piece("bottoms","Swim trunks",black),slides],"none",formal],
  ["Coherence","Prefer coherent repeat to changing into pool slides",[...formalSet,slides],"123",{...formal,previousOutfits:[[1,2,3]],avoidRepeatCore:true}],
  ["Coherence","A clean core without shoes is partial",[tee,jeans,{...trainers,laundryStatus:"in_wash"}],"12 partial"],
  ["Coherence","Never invent a bottom",[tee,trainers],"none"],
  ["Coherence","Unavailable lock cannot be substituted",[tee,jeans,trainers],"none",{requiredItemIds:[99]}],
  ["Coherence","Retain a clean locked top",[tee,polo,jeans,trainers],"234",{requiredItemIds:[2]}],
];

it("reports synthetic styling choices without grading the engine against its own score", () => {
  for (const [group,brief,rows,expected,options] of probes) {
    const inventory = numbered(rows);
    const result = generate({inventory,...options});
    const fit = result.outfit;
    const ids = fit?.pieces.map(p => p.item.id!) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(inventory.some(p => p.id === id && p.laundryStatus !== "in_wash")).toBe(true);
    const actual = fit ? ids.join("") + (fit.isPartial ? " partial" : "") : "none";
    console.log([group,brief,expected,actual,actual === expected ? "hit":"miss",
      fit?.pieces.map(p => p.item.name).join(" + ") ?? result.reasonCode,fit?.breakdown.colorScore,
      fit?.reasoning.split(".")[0]].join(" | "));
  }
});

it("compares weekly ID diversity with visible variety and checks protected days", async () => {
  const rows = [tee,{...tee,name:"White tee"},jeans,{...jeans,name:"Dark jeans"},trainers,plainShoe,
    {...trainers,laundryStatus:"in_wash" as const}];
  await db.wardrobe_items.bulkAdd(numbered(rows));
  const result = await curatePlanner(null);
  const week = await db.planned_slots.toArray();
  const ids = week.map(s => s.itemIds.join(","));
  const visible = week.map(s => s.itemIds.map(id => rows[id-1].name).join("+"));
  expect(week.flatMap(s => s.itemIds)).not.toContain(7);
  console.log("Week",result,ids,new Set(ids).size,new Set(visible).size);
  await setPlanSlotPiece("Mon","campus","tops",2);
  await setDayRestStatus("Tue","campus",true);
  const protectedDays = async () => (await db.planned_slots.toArray()).filter(s => ["Mon","Tue"].includes(s.day));
  const before = await protectedDays();
  expect((await curatePlanner(null)).protected).toBe(2);
  expect(await protectedDays()).toEqual(before);
  const otherDays = async () => (await db.planned_slots.toArray()).filter(s => s.day !== "Fri");
  const prior = await otherDays();
  await curatePlanner(null,"Fri");
  expect(await otherDays()).toEqual(prior);
  // Separate synthetic cohort, with genuine variety and no duplicate styling.
  await db.planned_slots.clear();
  await db.wardrobe_items.clear();
  const varied = [tee,blueTop,stripe,jeans,{...chino,color:"#D0BC98"},trainers,boots];
  await db.wardrobe_items.bulkAdd(numbered(varied));
  await curatePlanner({Mon:weather(18,21,true)});
  const plans = await db.planned_slots.toArray();
  console.log("Varied week",plans.map(s => s.itemIds.join(",")),new Set(plans.map(s => [s.topId,s.bottomId].join())).size);
});

it("checks ID order, mode sensitivity and the bounded pool", () => {
  const pick = (rows:WardrobeItem[],options:Options={}) =>
    generate({inventory:numbered(rows),...options}).outfit?.pieces.map(p => p.item.name).join("+");
  console.log("Dinner order",pick([polo,chino,slides,loafer],{occasion:"dinner"}),
    pick([polo,chino,loafer,slides],{occasion:"dinner"}));
  const early = Array.from({length:8},(_,i)=>({...dense,name:"Winter sweater "+i}));
  const hot = {weather:weather(27,35)};
  console.log("Heat",pick([...early,linen,jeans,trainers],hot),pick([linen,...early,jeans,trainers],hot));
  const complete = probes.filter(([, , rows,goal])=>goal!=="none" && !goal.includes("partial") &&
    rows.some((item,i)=>rows.slice(i+1).some(other=>other.category===item.category)));
  console.log("Mode changes",complete.filter(([, ,rows,,options])=>
    pick(rows,{...options,mode:"everyday"})!==pick(rows,{...options,mode:"creative"})).length,complete.length);
});
