import { expect, test, type Page } from "@playwright/test";
import type { PlanSlot } from "../src/lib/db";

async function slots(page: Page): Promise<PlanSlot[]> {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open("DrippyDB");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const database = req.result;
      const read = database.transaction("planned_slots").objectStore("planned_slots").getAll();
      read.onsuccess = () => { database.close(); resolve(read.result); };
      read.onerror = () => { database.close(); reject(read.error); };
    };
  }));
}

test("rotates outfits, regenerates one day, and preserves manual assignments on rest days", async ({ page }, info) => {
  await page.route("**/api.open-meteo.com/**", route => route.fulfill({json: {current: { temperature_2m: 20, weather_code: 0 }}}));
  await page.goto("/");
  await expect(page.getByRole("heading", {name: "Today’s Outfit"})).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    localStorage.setItem("drippy_configured_location", JSON.stringify({type:"manual",name:"Planner Test City",latitude:12,longitude:32}));
    const req = indexedDB.open("DrippyDB");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("wardrobe_items","readwrite");
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      const photo = document.createElement("canvas").toDataURL();
      for (const [i, category] of ["tops","tops","bottoms","bottoms","shoes","shoes"].entries()) {
        tx.objectStore("wardrobe_items").add({id:i+1, name: "Planner garment " + (i+1), category,
          color:i%2 ? "#222222" : "#FFFFFF", tags:[], season:[], imageUrl:photo + "#" + (i+1), favorite:false, createdAt:i});
      }
    };
  }));
  await page.goto("/planner");
  await expect(page.getByText(/Planner Test City/).first()).toBeVisible();
  await page.getByRole("button",{name:"Curate Week"}).click();
  await expect(page.getByText("Curated 7 days.")).toBeVisible();
  const initial = await slots(page);
  const top = initial.find(slot => slot.day === "Mon")!.topId;
  const image = page.getByAltText("Planner garment " + top, {exact:true});
  await expect(image).toHaveAttribute("src", new RegExp("^data:image/png;.*#" + top + "$"));
  expect(new Set(initial.map(slot => slot.itemIds.join(","))).size).toBe(7);
  await page.getByLabel("Recommendation mode").selectOption("creative");
  await page.getByRole("button",{name:"Curate Day"}).click();
  await expect(page.getByText("Curated 1 day.")).toBeVisible();
  expect((await slots(page)).filter(s=>s.day!=="Mon")).toEqual(initial.filter(s=>s.day!=="Mon"));
  await page.getByRole("button",{name:"Dinner",exact:true}).click();
  await page.getByRole("button",{name:"Rest Day",exact:true}).click();
  await expect(page.getByRole("button",{name:"Curate Day"})).toBeDisabled();
  const mon = (await slots(page)).find(slot => slot.day === "Mon")!;
  expect(mon.itemIds).not.toEqual(initial.find(slot => slot.day === "Mon")?.itemIds);
  await page.getByRole("button",{name:/replace top/i}).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button",{name:/replace top/i}).click();
  const alternative = mon.topId === 1 ? 2 : 1;
  await page.getByRole("dialog",{name:"Select Top"}).getByRole("button",{name:"Planner garment "+alternative,exact:true}).click();
  await expect.poll(async() => (await slots(page)).find(s=>s.day==="Mon")).toMatchObject({
    isRestDay:true, occasion:"dinner", topId:alternative, bottomId:mon.bottomId, footwearId:mon.footwearId, isLocked:true,
  });
  await page.reload();
  await expect(page.getByRole("button",{name:"Resume automatic planning"})).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
  await page.screenshot({path:info.outputPath("planner-rest.png"),fullPage:true});
  await page.getByRole("button",{name:"Resume automatic planning"}).click();
  await expect.poll(async() => (await slots(page)).find(s=>s.day==="Mon")).toMatchObject({isRestDay:false,occasion:"dinner",topId:alternative});
  await expect(page.getByRole("button",{name:"Unlock outfit"})).toBeVisible();
  await page.getByRole("button",{name:"Curate Week"}).click();
  await expect(page.getByText(/kept locked outfits/i)).toBeVisible();
  expect((await slots(page)).find(s=>s.day==="Mon")?.topId).toBe(alternative);
});

test("activity restrictions apply on Home, Studio and the selected Planner day",async({page})=>{
  await page.route("**/api.open-meteo.com/**",r=>r.abort());
  await page.goto("/");
  await expect(page.getByRole("heading",{name:"Today’s Outfit"})).toBeVisible();
  await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
    localStorage.setItem("drippy_configured_location",JSON.stringify({type:"manual",name:"Test City",latitude:12,longitude:32}));
    const req=indexedDB.open("DrippyDB");
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction("wardrobe_items","readwrite");
      tx.oncomplete=()=>{db.close();resolve();};
      tx.onabort=()=>{db.close();reject(tx.error);};
      for(const [i,name] of ["Henley","Chinos","Kolhapuri sandals","Waterproof trail boots"].entries()){
        tx.objectStore("wardrobe_items").add({id:i+1,name,category:["tops","bottoms","shoes","shoes"][i],
          color:"White",tags:[],season:[],imageUrl:"",favorite:false,createdAt:i});
      }
    };
  }));
  await page.reload();
  const shoes=page.getByLabel("Footwear requirement");
  await shoes.selectOption("walking");
  const today=page.getByRole("region",{name:"Today’s outfit"});
  await expect(today.getByText("Waterproof trail boots",{exact:true})).toBeVisible();
  await shoes.selectOption("athletic");
  await expect(today.getByText(/No compatible clean footwear/)).toBeVisible();
  await page.goto("/style");
  await page.getByLabel("Recommendation mode").selectOption("creative");
  await shoes.selectOption("waterproof");
  await expect(page.getByRole("img",{name:"Waterproof trail boots"})).toBeVisible();
  await page.goto("/planner");
  await shoes.selectOption("closed");
  await page.getByRole("button",{name:"Curate Day"}).click();
  await expect.poll(async()=> (await slots(page)).find(s=>s.day==="Mon")?.footwearId).toBe(4);
});
