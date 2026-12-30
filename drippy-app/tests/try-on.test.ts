import "fake-indexeddb/auto";
import {expect,it,vi,afterEach} from "vitest";
import sharp from "sharp";
import Dexie from "dexie";
import {db,saveIntake,safeDeleteWardrobeItem,editWardrobeItem} from "@/lib/db";
import {exportBackup,restoreBackup,exportBackupBlob} from "@/lib/backup";
import {compose,decodeImage,generatePreview,checkPerson} from "@/lib/bfl";
import {references,checkOutfit} from "@/lib/try-on";
import {POST} from "@/app/api/vton/route";
import {parseSuggestion} from "@/lib/garment-vision";
import {matte} from "@/lib/matte";
import {visualEvidence} from "@/lib/visual-styling";

const {vision}=vi.hoisted(()=>({vision:vi.fn()}));
vi.mock("@google/genai",()=>({GoogleGenAI:class {models={generateContent:vision}}}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.clearAllMocks();});
const photo=async(color:string)=>(await sharp({create:{width:600,height:780,channels:3,background:color}}).webp().toBuffer());
const swatches=await Promise.all(["red","green","blue","yellow","purple"].map(async color=>"data:image/webp;base64,"+(await photo(color)).toString("base64")));
const rows=["tops","bottoms","shoes","outerwear","accessories"].map((category,i)=>({id:i+1,category,imageUrl:swatches[i],name:["Kurta","Dhoti pants","Juttis","Nehru jacket","Dupatta"][i],color:"White",tags:[],season:[],createdAt:i,favorite:false}));
const refs=references(rows);
const signal=new AbortController().signal;
const job={id:"job",polling_url:"https://api.bfl.ai/v1/get_result?id=job"};
const ready={status:"Ready",result:{sample:"https://delivery.bfl.ai/synthetic.webp"}};
const run=(grid={garment:"grid",prompt:"prompt"})=>generatePreview("mock","person",grid,signal,()=>{},0);
const ok={onePerson:true,visibleBody:true,bothFeet:true,clearFace:true};

it("upgrades v2 in place, saves sources atomically, restores private photos only by opt-in and cleans up",async()=>{
  await db.delete();
  const old=new Dexie("DrippyDB");
  old.version(2).stores({wardrobe_items:"++id, name, category, color, brand, favorite, createdAt",outfits:"++id, name, occasion, favorite, createdAt, lastWorn",planned_slots:"++id, day, track, [day+track], updatedAt"});
  await old.table("wardrobe_items").add(rows[0]);old.close();
  await db.open();
  expect(await db.wardrobe_items.get(1)).toEqual(rows[0]);
  const t=performance.now();
  await saveIntake(rows.slice(1),[swatches[2]]);
  console.log("4 synthetic records + 1 source, fake-indexeddb ms",performance.now()-t);
  await editWardrobeItem(2,{material:"Silk"},()=>true);
  expect((await db.originals.get(2))?.image).toBe(swatches[2]);
  await db.previews.add({names:["Test"],createdAt:1,verified:false,image:swatches[3]});
  const ordinary=await exportBackup();
  expect(ordinary.previews).toBeUndefined();
  const privateCopy=JSON.parse(await (await exportBackupBlob(true)).text());
  await safeDeleteWardrobeItem(2);
  expect(await db.originals.count()).toBe(0);
  await restoreBackup(ordinary);
  expect(await db.previews.count()).toBe(1);
  await db.previews.clear();
  await restoreBackup(privateCopy);
  expect(await exportBackup(true)).toEqual(privateCopy);
  await expect(restoreBackup({...ordinary,originals:[{id:500,image:swatches[0]}]})).rejects.toThrow();
  expect(await exportBackup(true)).toEqual(privateCopy);
  const failure=vi.spyOn(db.originals,"bulkAdd").mockRejectedValueOnce(new Error("quota"));
  await expect(saveIntake([{...rows[0],id:21}],[swatches[0]])).rejects.toThrow("quota");
  failure.mockRestore();
  expect(await db.wardrobe_items.get(21)).toBeUndefined();
});
it("matte keeps interior print, clears gaps and samples foreground",()=>{
  const pixels=new Uint8ClampedArray(100*100*4).fill(255);
  for(let x=20;x<80;x++)for(let y=20;y<80;y++)pixels.set([10,20,140,255],(100*y+x)*4);
  pixels.set([255,255,255,255],4040*4);
  pixels.set([240,240,240,255],4041*4);
  expect(matte(pixels,100,100)?.[0].share).toBeGreaterThan(95);
  expect([pixels[3],pixels[4040*4+3],pixels[4041*4+3]]).toEqual([0,0,255]);
});
it("isolates malformed fields and never lets a prediction confirm composition",()=>{
  const d=parseSuggestion({name:"Kurti",category:"Top",occasions:[],uncertain:false,color:"Teal",sleeves:"Long sleeves",collar:{},fit:"Unknown",pattern:"Stripes",patternScale:"fine",inferredMaterial:"silk",material:"wool",evidence:[{field:"inferredMaterial",source:"observed",confidence:"low"}]});
  expect(d).toMatchObject({sleeves:"Long sleeves",uncertain:true,evidence:{inferredMaterial:{source:"inferred"}}});
  expect([d.material,d.collar,d.fit]).toEqual([undefined,undefined,undefined]);
  expect(visualEvidence({...rows[0],...d},"top","").print).toMatchObject({kind:"stripe",scale:"small"});
  const start=performance.now();
  for(let n=0;n<1000;n++)parseSuggestion(d);
  console.log("1000 schema validations ms",performance.now()-start);
});
it.each(["Sneakers","Boots","Loafers","Sandals","Juttis"])("keeps actual %s pixels and IDs",async name=>{
  const inputs=references([rows[0],rows[1],{...rows[2],name}]);
  const start=performance.now();
  const grid=await compose(inputs);
  console.log("Composite ms / base64 bytes",name,performance.now()-start,grid.garment.length);
  expect(grid.prompt).toContain("row 2 column 1 footwear");
  const sample=await sharp(Buffer.from(grid.garment,"base64")).extract({left:250,top:750,width:1,height:1}).raw().toBuffer();
  expect(sample[2]).toBeGreaterThan(235);
  expect(sample[0]).toBeLessThan(20);
});
it("keeps traditional layers, supports dresses, rejects incomplete or linked references",async()=>{
  const grid=await compose(refs);
  expect(grid.prompt).toMatch(/outerwear.*accessory/);
  expect(()=>checkOutfit([{...refs[0],role:"one_piece"},refs[2]])).not.toThrow();
  for(const invalid of [refs.slice(0,2),[...refs,refs[1]],[...refs.slice(0,2),{...refs[2],image:"https://example.org"}]])expect(()=>checkOutfit(invalid)).toThrow();
  await expect(decodeImage(swatches[0].replace("webp","jpeg"))).rejects.toThrow();
  await expect(decodeImage("data:image/jpeg;base64,AAAA")).rejects.toThrow();
});
it.each(Object.keys(ok))("blocks unsuitable framing for %s",async key=>{
  vision.mockResolvedValueOnce({text:JSON.stringify({...ok,[key]:false})});
  await expect(checkPerson("person","mock",signal)).rejects.toThrow(/feet/);
});
it("submits once, polls, verifies bytes and never sends credentials to delivery",async()=>{
  const api=vi.fn().mockResolvedValueOnce(Response.json(job)).mockResolvedValueOnce(Response.json({status:"Pending"}))
    .mockResolvedValueOnce(Response.json(ready)).mockResolvedValueOnce(new Response(new Uint8Array(await photo("green"))));
  vi.stubGlobal("fetch",api);
  const grid=await compose(refs);
  const start=performance.now();
  expect(await run(grid)).toBe(swatches[1]);
  console.log("Mock poll and output validation ms",performance.now()-start);
  expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({...grid,person:"person",output_format:"webp"});
  expect(api.mock.calls[3][1].headers).toBeUndefined();
  expect(api.mock.calls.filter(c=>c[1].method==="POST")).toHaveLength(1);
});
it.each([401,402,429,503])("does not retry failed %i submission",async status=>{
  const api=vi.fn().mockResolvedValue(new Response(null,{status}));vi.stubGlobal("fetch",api);
  await expect(run()).rejects.toThrow();expect(api).toHaveBeenCalledOnce();
});
it("blocks redirects to untrusted status hosts",async()=>{
  const api=vi.fn().mockResolvedValue(Response.json({...job,polling_url:"https://example.org/v1/get_result?id=job"}));
  vi.stubGlobal("fetch",api);
  await expect(run()).rejects.toThrow(/address/);expect(api).toHaveBeenCalledOnce();
});
it("fails closed on moderation, invalid output and timeout",async()=>{
  const api=vi.fn();vi.stubGlobal("fetch",api);
  api.mockResolvedValueOnce(Response.json(job)).mockResolvedValueOnce(Response.json({status:"Content Moderated"}));
  await expect(run()).rejects.toThrow();
  api.mockResolvedValueOnce(Response.json(job)).mockResolvedValueOnce(Response.json(ready)).mockResolvedValueOnce(new Response("bad"));
  await expect(run()).rejects.toThrow();
  api.mockResolvedValueOnce(Response.json(job)).mockImplementation(async()=>Response.json({status:"Pending"}));
  await expect(run()).rejects.toThrow(/timed out/);
});
it("requires local origin and rejects duplicate generation IDs",async()=>{
  vi.stubEnv("DRIPPY_PERSON_CHECKS","paid");vi.stubEnv("BFL_API_KEY","mock");vi.stubEnv("GEMINI_API_KEY","mock");
  const req=(origin="http://localhost")=>new Request("http://localhost/api/vton",{method:"POST",headers:{origin,host:"localhost","x-preview-request":crypto.randomUUID(),"content-type":"application/json"},body:JSON.stringify({consent:true,person:swatches[1],refs})});
  expect((await POST(req("https://example.com"))).status).toBe(403);
  const api=vi.fn().mockResolvedValue(new Response(null,{status:401}));vi.stubGlobal("fetch",api);
  vision.mockResolvedValueOnce({text:JSON.stringify(ok)});
  const r=req(),duplicate=r.clone();
  expect(await (await POST(r)).text()).toContain("authentication failed");
  expect((await POST(duplicate)).status).toBe(409);
  expect(api).toHaveBeenCalledOnce();
});
