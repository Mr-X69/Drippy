import { expect, test, type Page } from "@playwright/test";
import type { Outfit, PlanSlot } from "../src/lib/db";

const inventory = [
  [1,"Black shirt","tops","Black","#202020"],
  [2,"Cobalt tee","tops","Cobalt","#0047ab"],
  [3,"White trousers","bottoms","White","#e7e1d8"],
  [4,"Rust trousers","bottoms","Rust","#b75334"],
  [5,"White shoes","shoes","White","#eeeade"],
  [6,"Slate shoes","shoes","Slate","#64748b"],
] as const;

async function seed(page: Page) {
  await page.evaluate(garments => new Promise<void>((resolve,reject) => {
    const request = indexedDB.open("DrippyDB");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("wardrobe_items","readwrite");
      tx.oncomplete = () => {db.close();resolve();};
      tx.onabort = () => {db.close();reject(tx.error);};
      const canvas = document.createElement("canvas");
      canvas.width = 48; canvas.height = 60;
      const context = canvas.getContext("2d")!;
      for (const [id,name,category,color,hex] of garments) {
        context.fillStyle = "#f5f2eb"; context.fillRect(0,0,48,60);
        context.fillStyle = hex; context.fillRect(9,8,30,44);
        tx.objectStore("wardrobe_items").add({id,name,category,color,imageUrl:canvas.toDataURL(),
          createdAt:id, favorite:false, tags:[], season:[], laundryStatus:"clean"});
      }
    };
  }),inventory);
}

async function records<T>(page: Page, table: string): Promise<T[]> {
  return page.evaluate(name => new Promise((resolve,reject) => {
    const request = indexedDB.open("DrippyDB");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const query = db.transaction(name).objectStore(name).getAll();
      query.onsuccess = () => {db.close();resolve(query.result);};
      query.onerror = () => {db.close();reject(query.error);};
    };
  }),table);
}

test.beforeEach(async ({page}) => {
  await page.route("**/api/{autotag,vton,curate}",route => route.abort());
  await page.clock.setFixedTime(new Date("2026-03-11T12:00:00Z"));
  await page.addInitScript(() => {
    localStorage.setItem("drippy_configured_location",JSON.stringify({type:"manual",name:"Test city",latitude:12,longitude:32}));
  });
  await page.route("**/api.open-meteo.com/**",route => route.fulfill({json:{timezone:"Etc/UTC",daily:{
    time:["2026-03-11"],temperature_2m_min:[18],temperature_2m_max:[23],weather_code:[0],
    precipitation_probability_max:[0],rain_sum:[0],wind_speed_10m_max:[8],
  }}}));
  await page.goto("/");
  await expect(page.getByText("Add garments to get your first outfit.")).toBeVisible();
});

test("keeps a dated daily outfit, honors locks, and samples a real alternative", async ({page},info) => {
  await seed(page);
  await page.reload();
  const daily = page.getByRole("region",{name:"Today’s outfit"});
  const match = page.getByRole("region",{name:"Random Match"});
  const photos = (region: typeof daily) => region.getByRole("img").evaluateAll(images => images.map(img => img.getAttribute("alt")!));
  await expect(daily.getByRole("img")).toHaveCount(3);
  await expect(daily).toContainText("Forecast · Clear Sky · 18°–23°C");
  const initial = await photos(daily);
  await page.reload();
  await expect.poll(() => photos(daily)).toEqual(initial);
  await daily.getByRole("button",{name:"Open outfit"}).click();
  await daily.getByRole("checkbox",{name:"Lock " + initial[0],exact:true}).check();
  await daily.getByRole("button",{name:"Refresh outfit"}).click();
  await expect.poll(() => photos(daily)).not.toEqual(initial);
  const changed = await photos(daily);
  expect(changed[0]).toBe(initial[0]);
  await page.reload();
  await expect.poll(() => photos(daily)).toEqual(changed);
  await daily.getByRole("button",{name:"Open outfit"}).click();
  await expect(daily.getByRole("checkbox",{name:"Lock "+initial[0],exact:true})).toBeChecked();
  await daily.getByRole("button",{name:"Hide outfit details"}).click();
  await match.getByRole("button",{name:"Find a match"}).click();
  await expect(match.getByRole("img")).toHaveCount(3);
  const alternative = await photos(match);
  expect(alternative).not.toEqual(changed);
  expect(alternative.every(name => inventory.some(row => row[1] === name))).toBe(true);
  await match.getByRole("button",{name:"Regenerate match"}).click();
  await expect.poll(() => photos(match)).not.toEqual(alternative);
  await page.evaluate(() => window.scrollTo({top:0,behavior:"instant"}));
  await page.screenshot({path:info.outputPath("home-outfits.png"),animations:"disabled"});
  await page.getByRole("link",{name:"My Wardrobe"}).click();
  await expect(page.getByRole("heading",{name:"My Wardrobe"})).toBeVisible();
  const card = page.locator("article").filter({has:page.getByRole("heading",{name:changed[0],exact:true})});
  await card.getByTitle("Send to Laundry").click();
  await expect(daily.getByRole("img",{name:changed[0],exact:true})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
});

test("opens saved photos, reuses exact IDs, edits a look and handles deleted items", async ({page},info) => {
  await seed(page);
  await page.reload();
  const daily = page.getByRole("region",{name:"Today’s outfit"});
  await daily.getByRole("button",{name:"Save look",exact:true}).click();
  await expect(page.getByText("Look saved.",{exact:true})).toBeVisible();
  const [look] = await records<Outfit>(page,"outfits");
  expect(look.itemIds).toHaveLength(3);
  await page.getByRole("link",{name:"Saved looks",exact:true}).click();
  await expect(page).toHaveURL(/\?library=1$/);
  const browse = () => page.getByRole("button",{name:look.name,exact:false}).click();
  await browse();
  await expect(page.getByRole("img")).toHaveCount(3);
  await expect(page.getByText(look.description!,{exact:true})).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
  await page.screenshot({path:info.outputPath("saved-look.png"),animations:"disabled"});
  await page.getByRole("button",{name:"Use on Mon"}).click();
  await expect(page.getByText("Look added to planner.",{exact:true})).toBeVisible();
  expect((await records<PlanSlot>(page,"planned_slots"))[0].itemIds).toEqual(look.itemIds);
  await page.getByRole("link",{name:"Edit in Style Lab"}).click();
  await expect(page.getByRole("heading",{name:"Style Lab"})).toBeVisible();
  await page.getByRole("button",{name:"Modify this look"}).click();
  const target = inventory.find(row => row[0] === look.itemIds[0])![1];
  const candidate = page.getByRole("img",{name:target,exact:true}).locator("xpath=ancestor::li");
  await expect(candidate.getByRole("checkbox")).toBeChecked();
  await page.getByRole("button",{name:"Update saved look"}).click();
  await expect(page.getByText("Look updated.",{exact:true})).toBeVisible();
  expect(await records<Outfit>(page,"outfits")).toMatchObject([{id:look.id,itemIds:look.itemIds}]);

  await page.getByRole("link",{name:"Home",exact:true}).click();
  page.on("dialog",dialog => dialog.accept());
  const card = page.locator("article").filter({has:page.getByRole("heading",{name:target,exact:true})});
  await card.getByTitle("Send to Laundry").click();
  await page.getByRole("link",{name:"Saved looks",exact:true}).click();
  await expect(page).toHaveURL(/\?library=1$/);
  await browse();
  await expect(page.getByText("Unavailable · In laundry")).toBeVisible();
  await page.getByRole("link",{name:"Home",exact:true}).first().click();
  await page.getByRole("button",{name:"Delete " + target,exact:true}).click();
  await expect.poll(async () => (await records<Outfit>(page,"outfits"))[0].removedItemCount).toBe(1);
  await page.getByRole("link",{name:"Saved looks",exact:true}).click();
  await expect(page).toHaveURL(/\?library=1$/);
  await page.reload();
  await browse();
  await expect(page.getByText("1 garment is no longer in your wardrobe.")).toBeVisible();
  await expect(page.getByRole("img",{name:target,exact:true})).toHaveCount(0);
  await page.getByRole("button",{name:"Delete look"}).click();
  await expect(page.getByText("Look deleted.",{exact:true})).toBeVisible();
  expect(await records<Outfit>(page,"outfits")).toEqual([]);
});
