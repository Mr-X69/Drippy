import { expect, test } from "@playwright/test";
import type { Outfit } from "../src/lib/db";

test("switches recommendation modes, locks a garment, and saves real inventory IDs", async ({page}, info) => {
  await page.route("**/api.open-meteo.com/**", route => route.abort());
  await page.route("**/api/{autotag,vton,curate}", route => route.abort());
  await page.goto("/style");
  await expect(page.getByRole("heading",{name:"Style Lab"})).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve,reject) => {
    const request = indexedDB.open("DrippyDB");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction("wardrobe_items","readwrite");
      tx.oncomplete = () => {database.close(); resolve();};
      tx.onabort = () => {database.close(); reject(tx.error);};
      for (const [id,name,category,color] of [
        [1,"Black shirt","tops","Black"],[2,"Cobalt shirt","tops","Cobalt"],
        [3,"Rust trousers","bottoms","Rust"],[4,"White shoes","shoes","White"],
      ] as const) {
        tx.objectStore("wardrobe_items").add({id,name,category,color,imageUrl:"",tags:[],season:[],favorite:false,createdAt:id});
      }
    };
  }));
  await page.reload();
  await expect(page.getByRole("img",{name:"Black shirt"})).toBeVisible();
  await page.getByLabel("Recommendation mode").selectOption("creative");
  await expect(page.getByRole("img",{name:"Cobalt shirt"})).toBeVisible();
  const trousers = page.getByRole("img",{name:"Rust trousers"}).locator("xpath=ancestor::li");
  await trousers.getByRole("checkbox",{name:"Lock"}).check();
  await expect(page.getByRole("img",{name:"Rust trousers"})).toBeVisible();
  await page.screenshot({path:info.outputPath("creative-outfit.png"),fullPage:true});
  await page.getByRole("button",{name:"Save look"}).click();
  await expect(page.getByRole("status").filter({hasText:"Look saved."})).toBeVisible();
  const looks = await page.evaluate(() => new Promise<Outfit[]>((resolve,reject) => {
    const request = indexedDB.open("DrippyDB");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const query = database.transaction("outfits").objectStore("outfits").getAll();
      query.onsuccess = () => {database.close(); resolve(query.result);};
      query.onerror = () => {database.close(); reject(query.error);};
    };
  }));
  expect(looks).toMatchObject([{itemIds:[2,3,4],tags:["creative"]}]);
  await page.reload();
  await expect(page.getByText("Cobalt shirt + Rust trousers + White shoes")).toBeVisible();
});
