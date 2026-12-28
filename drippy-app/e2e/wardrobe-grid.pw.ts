import { expect, test } from "@playwright/test";

test("bounds the grid, searches all records and restores focus after modal dismissal", async ({page}, info) => {
  await page.route("**/api.open-meteo.com/**", route => route.abort());
  await page.goto("/");
  await expect(page.getByText("Add garments to get your first outfit.")).toBeVisible();
  await page.evaluate(() => new Promise<void>((resolve,reject) => {
    const request = indexedDB.open("DrippyDB");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const database = request.result;
      const tx = database.transaction("wardrobe_items","readwrite");
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
      for (let i = 0; i < 160; i++) {
        tx.objectStore("wardrobe_items").add({name:"Grid piece " + i, category:i % 2 ? "tops" : "bottoms",
          tags:[],season:[],createdAt:i,favorite:false,color:"Black",imageUrl:i === 159 ? "data:image/jpeg;base64,broken" : ""});
      }
    };
  }));
  await page.reload();
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(24);
  const first = cards.first();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("img")).toHaveAttribute("src", /^data:image\/svg/);
  await page.getByRole("button",{name:/Show more garments/}).click();
  await expect(first.locator("img")).toHaveCount(0);
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("img")).toHaveAttribute("src", /^data:image\/svg/);
  await expect(cards).toHaveCount(48);
  await page.getByRole("button",{name:"Toggle search"}).click();
  await page.getByLabel("Search wardrobe").fill("Grid piece 0");
  await expect(cards).toHaveCount(1);
  const edit = page.getByRole("button",{name:"Edit Grid piece 0"});
  await edit.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog",{name:"Edit garment"});
  await expect(dialog).toBeVisible();
  await page.screenshot({path:info.outputPath("edit.png"),animations:"disabled"});
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  const add = page.getByRole("button",{name:"Add garment",exact:true});
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog",{name:"Add garments"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(add).toBeFocused();
  await page.getByLabel("Clear search").click();
  await expect(cards).toHaveCount(24);
  await page.getByRole("link",{name:"My Wardrobe"}).click();
  await page.screenshot({path:info.outputPath("grid.png"),animations:"disabled"});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
});
