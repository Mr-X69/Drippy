import { expect,it,vi } from "vitest";
import { readFileSync } from "node:fs";
import { cases,inspect,packet,sparseChecks } from "../scripts/fashion-evaluation/cases.mjs";
import { page } from "../scripts/fashion-evaluation/build.mjs";
import { analyse,agreement } from "../scripts/fashion-evaluation/analysis.mjs";
import { decode,encode,headers,validate } from "../scripts/fashion-evaluation/responses.mjs";

vi.mock("@/lib/db",()=>{throw Error("Personal storage module imported")});
const rows=cases();
const make=(id:string)=>packet(rows,"test",id);
const packets={R01:make("R01"),R02:make("R02"),R03:make("R03")};
const p=packets.R01.publicData;
type Packet=typeof packets.R01;
function response(person:Packet,id:string,winner:number,value=4){
  const {batch,reviewer}=person.publicData;
  return {batch,reviewer,id,choice:person.key[id][0]===winner?"A":"B",
    ...Object.fromEntries(headers.slice(4,12).map(k=>[k,value])),reason:"Footwear",comment:'=1+2, "colour"\nकुर्ता'};
}

it("uses only synthetic records and generates distinct reproducible pairs",()=>{
  expect(rows.length).toBeGreaterThanOrEqual(80);
  expect(new Set(rows.map(s=>s.id)).size).toBe(rows.length);
  expect(new Set(rows.map(s=>s.size)).size).toBe(4);
  expect(new Set(rows.map(s=>s.group)).size).toBe(6);
  for(const s of rows){
    expect(s.inventory.every(item=>item.imageUrl==="" && item.createdAt===item.id)).toBe(true);
    expect(s.candidates[0].ids).not.toEqual(s.candidates[1].ids);
    for(const c of s.candidates) {
      expect(inspect(s,c).filter(issue=>/role|inventory|unknown|laundry|lock|partial|base/.test(issue))).toEqual([]);
    }
  }
  expect(cases()).toEqual(rows);
  expect(sparseChecks()).toHaveLength(2);
});

it("checks constraints using fixture truth independently of engine scores",()=>{
  const s=rows[0], c=s.candidates[0];
  expect(inspect(s,{...c,ids:[999]})).toContain("unknown ID");
  expect(inspect({...s,locks:[999]},c)).toContain("missing lock");
  expect(inspect({...s,inventory:s.inventory.map(item=>({...item,laundryStatus:"in_wash"}))},c)).toContain("laundry");
  expect(inspect({...s,rules:{waterproof:true}},c)).toContain("required waterproof footwear missing");
  expect(inspect(s,{...c,partial:true})).toContain("invalid partial");
});

it("repeats the same shuffle and conceals scores, provenance and private IDs",()=>{
  expect(make("R01")).toEqual(packets.R01);
  expect(packets.R02.key).not.toEqual(packets.R01.key);
  expect(new Set(Object.values(packets.R01.key).map(pair=>String(pair)))).toEqual(new Set(["1,0","0,1"]));
  const html=page(p);
  expect(html).not.toMatch(/indexedDB|localStorage|fetch\(|XMLHttpRequest|breakdown|violations|reasoning|anchorItemId/);
  expect(JSON.stringify(p)).not.toMatch(/"mode"|"key"|"inventory"|"ids"|"candidates"|"formality"/);
  expect(readFileSync("scripts/fashion-evaluation/cases.mjs","utf8")).not.toMatch(/lib\/db|indexedDB/);
});

it("hides incomplete image sets and separates image batches",()=>{
  const s=rows[0];
  const assets=Object.fromEntries(s.inventory.map(item=>[s.id+"/"+item.id,"data:image/png;base64,AA=="]));
  const full=packet([s],"photo","R01",assets).publicData;
  type Look = {pieces: {photo?:string}[]};
  expect(full.cards[0].looks.every((l:Look)=>l.pieces.every(piece=>!!piece.photo))).toBe(true);
  delete assets[s.id+"/"+s.candidates[0].ids[0]];
  const partial=packet([s],"photo","R01",assets).publicData;
  expect(partial.cards[0].looks.every((l:Look)=>l.pieces.every(piece=>!piece.photo))).toBe(true);
  expect(full.batch).not.toBe(partial.batch);
});

it.each(["csv","json"])("round trips independent reviewer files in %s",format=>{
  const votes=[response(packets.R01,rows[0].id,1),response(packets.R01,rows[1].id,0)];
  const file=encode(votes,format);
  expect(decode(file,format,p)).toEqual(votes);
  expect(()=>decode(file,format,packets.R02.publicData)).toThrow();
  expect(()=>decode("broken",format,p)).toThrow();
});

it("rejects malformed votes and duplicate imports",()=>{
  const v=response(packets.R01,rows[0].id,0);
  for(const bad of [[],[{}],[v,v],[{...v,choice:"skip"}],[{...v,A_occasion:6}],[{...v,id:"unknown"}],[{...v,batch:"old"}]]) {
    expect(()=>validate(bad,p)).toThrow();
  }
  expect(()=>analyse(rows,packets,[v,v])).toThrow();
  expect(analyse(rows,packets,[]).humanStatus).toBe("PENDING");
});

it("unblinds before computing win rates, stratified means and disagreement",()=>{
  // Which briefs regenerate changes when the engine recognises more colours.
  const id=rows.find(s=>s.design==="regenerate" && s.size==="limited" &&
    s.candidates.every(c=>c.roles.includes("footwear")))!.id;
  const result=analyse(rows,packets,[response(packets.R01,id,0,1),response(packets.R02,id,0,5),response(packets.R03,id,1,3)]);
  expect(result.agreement.disagreement).toBeCloseTo(2/3);
  expect(result.casesWithThree).toBe(1);
  expect(result.perCase[id]).toEqual({0:2,1:1});
  expect(result.breakdown["category/shoes"].ratings.overall).toEqual({median:3,mean:3});
  expect(result.breakdown["size/limited"].appearances).toBe(6);
  expect(result.breakdown["design/regenerate/primary"].winShare).toBeCloseTo(2/3);
  expect(agreement([[0,0],[1,1]]).nominalAlpha).toBe(1);
  expect(agreement([[0,1],[1,0]]).nominalAlpha).toBeCloseTo(-0.5);
  expect(agreement([[1,1],[1]]).nominalAlpha).toBeNull();
  expect(agreement([[1],[0]]).disagreement).toBeNull();
});
