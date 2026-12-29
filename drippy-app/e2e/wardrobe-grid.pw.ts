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
  // Keep the real scan transaction open until the count and preview render.
  await page.addInitScript(() => {
    const proto = IDBObjectStore.prototype;
    const original = proto.getAll;
    const count = proto.count;
    let reads = 0;
    proto.count = function (...args) {
      if (this.name === "wardrobe_items") document.documentElement.dataset.reads = String(++reads);
      return count.apply(this, args);
    };
    proto.getAll = function (...args) {
      if (this.name === "wardrobe_items") {
        proto.getAll = original;
        const hold = () => {
          if (!document.documentElement.dataset.release) this.getKey(1).onsuccess = hold;
        };
        hold();
      }
      return original.apply(this, args);
    };
  });
  await page.reload();
  const cards = page.getByRole("article");
  const summary = page.locator("#my-wardrobe + section");
  await expect(summary).toContainText("Showing 160 pieces");
  await expect(summary.getByRole("status")).toBeVisible();
  await expect(cards).toHaveCount(6);
  await page.getByRole("button",{name:"Tops",exact:true}).click();
  await expect(summary).not.toContainText("Showing");
  await page.evaluate(() => { document.documentElement.dataset.release = "1"; });
  await expect(summary).toContainText("Showing 80 pieces");
  await page.getByRole("button",{name:"All",exact:true}).click();
  await expect(summary).toContainText("Showing 160 pieces");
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
  await expect(summary).toContainText("Showing 1 piece");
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
  await expect(summary).toContainText("Showing 160 pieces");
  await expect(page.locator("html")).toHaveAttribute("data-reads","1");
  await expect(cards).toHaveCount(24);
  await page.getByRole("link",{name:"My Wardrobe"}).click();
  await page.screenshot({path:info.outputPath("grid.png"),animations:"disabled"});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
});

test("count failure falls back to the full index; failed scans never report an empty wardrobe", async ({page}) => {
  await page.route("**/api.open-meteo.com/**", route => route.abort());
  await page.goto("/");
  const summary = page.locator("#my-wardrobe + section");
  await expect(summary).toContainText("Showing 0 pieces");
  await page.getByRole("button",{name:"Add garment",exact:true}).click();
  await page.getByPlaceholder("e.g. Pleated Slate Wool Trousers").fill("Count test");
  await page.getByRole("button",{name:"Add to Wardrobe",exact:true}).click();
  await expect(summary).toContainText("Showing 1 piece");
  await page.addInitScript(() => {
    const proto = IDBObjectStore.prototype;
    const method = location.search === "?scan" ? "getAll" : "count";
    const original = proto[method];
    Object.defineProperty(proto, method, {value(this: IDBObjectStore, ...args: unknown[]) {
      if (this.name === "wardrobe_items") throw new DOMException("Synthetic read failure", "UnknownError");
      return Reflect.apply(original, this, args);
    }});
  });
  await page.goto("/?scan");
  await expect(page.getByText(/Could not load wardrobe/)).toBeVisible();
  await expect(summary).toContainText("Showing 1 piece");
  await page.goto("/");
  await expect(summary).toContainText("Showing 1 piece");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button",{name:"Delete Count test"}).click();
  await expect(summary).toContainText("Showing 0 pieces");
});
