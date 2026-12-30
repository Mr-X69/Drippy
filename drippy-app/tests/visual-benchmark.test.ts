import { expect, it } from "vitest";
import type { WardrobeItem } from "@/lib/db";
import { generateDeterministicOutfit as generate, type RecommendationMode } from "@/lib/outfit-engine";

// Editorial comparisons, independent from the hard safety and Planner regressions.
// Hold colour, role and dress code constant. Give the competing option the first
// alphabetical tie-break so indifference does not count as editorial agreement.
type Detail = Pick<WardrobeItem,"style"|"pattern"> & {favorite?:boolean};
const print = (pattern:string) => ({pattern});
const fit = (style:string) => ({style});
const broad = print("broad stripes"), check = print("large checks"), fine = print("fine pinstripes");
const solid = print("solid"), graphic = print("high-contrast graphic");
const wide = fit("wide-leg"), slim = fit("slim"), roomy = fit("oversized");
const plain = fit("straight");
type Brief = [string, string, Detail, Detail, Detail, RecommendationMode?, ("shoes"|"outerwear")?];
// Group, brief, fixed garment, expected partner, alternative, optional mode.
// Most compare bottoms. Shoes and outerwear have separate fixed bottoms.
const briefs: Brief[] = [
  ["Print","Broad stripes leave room for a solid",broad,solid,check],
  ["Print","A quiet secondary scale supports large checks",check,fine,broad],
  ["Print","Graphic tee gets neutral support",graphic,solid,print("bold geometric")],
  ["Print","Tonal motif over competing high contrast",broad,print("low-contrast small floral"),print("high-contrast small floral")],
  ["Print","Sparse dots over dense dots",check,print("sparse small dots"),print("dense small dots")],
  ["Print","Medium plaid over a second dominant print",graphic,print("medium plaid"),print("large plaid")],
  ["Print","One floral focal point",print("large floral"),solid,print("busy geometric")],
  ["Print","Low contrast check is quieter than a bold one",broad,print("tonal checks"),print("bold checks")],
  ["Print","Avoid a third statement on shoes",broad,solid,graphic,"everyday","shoes"],
  ["Mode","Everyday keeps stripes quiet",broad,solid,fine],
  ["Mode","Creative mixes thin and broad stripes",broad,fine,solid,"creative"],
  ["Mode","Creative supports a bold floral with micro checks",print("large floral"),print("micro checks"),solid,"creative"],
  ["Mode","Creative avoids two equally loud prints",broad,solid,check,"creative"],
  ["Mode","Creative mixes medium and fine prints",print("medium geometric"),fine,solid,"creative"],
  ["Mode","Creative uses ribbing as a single accent",{},fit("ribbed"),{},"creative"],
  ["Material","Linen and cotton",fit("linen"),fit("cotton"),{}],
  ["Material","Knitwear and denim",fit("knitwear"),fit("denim"),{}],
  ["Material","Tailoring and leather shoes",fit("tailored"),fit("leather"),{},"everyday","shoes"],
  ["Material","Cotton and casual suede shoes",fit("cotton"),fit("suede"),{},"everyday","shoes"],
  ["Material","Chunky knit with a quiet lower half",fit("chunky knit"),fit("smooth"),fit("heavy rib")],
  ["Material","Creative avoids doubling bulky surfaces",fit("chunky knit"),fit("cotton"),fit("bulky quilted"),"creative"],
  ["Fit","Oversized top with straight jeans",roomy,plain,wide],
  ["Fit","Oversized top with tapered trousers",roomy,fit("tapered"),wide],
  ["Fit","Fitted top with wide trousers",fit("fitted"),wide,slim],
  ["Fit","Cropped top with a high rise",fit("cropped"),fit("high-rise"),fit("low-rise")],
  ["Fit","Allow room for layering",roomy,fit("relaxed"),slim,"everyday","outerwear"],
  ["Fit","Creative explores relaxed volume",roomy,wide,{},"creative"],
  ["Fit","Creative values a strong proportion contrast",slim,wide,plain,"creative"],
  ["Fit","Close coat over bulky knit loses to roomy coat",fit("chunky knit"),roomy,slim,"everyday","outerwear"],
  ["Unknown","Unrecorded fit remains usable",{}, {favorite:true},{}],
];

it("reports editorial agreement without turning aesthetic preferences into safety rules",()=>{
  const groups = new Map<string,number[]>();
  for (const [group,brief,fixed,wanted,other,mode="everyday",category="bottoms"] of briefs) {
    const shoe = category === "shoes", layer = category === "outerwear";
    const make = (id:number,category:string,name:string,attrs:Detail):WardrobeItem => ({
      id,category,name,color:category==="tops"?"White":"Black",tags:[],season:[],
      imageUrl:"",createdAt:0,favorite:false,formality:"casual",...attrs,
    });
    const inventory = [
      make(1,"tops","Top",fixed),make(2,category,"A",other),make(3,category,"B",wanted),
      make(4,shoe||layer?"bottoms":"shoes","Basic",shoe && group==="Print"?check:{}),
    ];
    if (layer) inventory.push(make(5,"shoes","Shoes",{}));
    const result = generate({inventory,mode,weather:layer ? {date:"2026-10-01",minTemperature:8,maxTemperature:12,
      category:"clear",condition:"Clear",rainfall:0,precipitationProbability:0,weatherCode:0,windSpeed:0}:null});
    expect(result.outfit).toBeDefined();
    const selected = result.outfit!.pieces.find(p=>p.item.category===category)?.item;
    const counts = groups.get(group) ?? [0,0];
    counts[1]++;
    if (selected?.id===3) counts[0]++;
    else console.info("Editorial miss",brief,selected?.style,selected?.pattern);
    groups.set(group,counts);
  }
  console.info("Visual briefs",Object.fromEntries(groups));
});
