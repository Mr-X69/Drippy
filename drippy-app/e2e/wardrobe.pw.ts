import { expect, test } from "@playwright/test";

test("preserves an existing wardrobe and its references through startup", async ({ page }, info) => {
  await page.route("**/api.open-meteo.com/**", route => route.fulfill({ json: {
    current: { temperature_2m: 22, weather_code: 0 },
  } }));
  await page.route("**/api/{autotag,vton,curate}", route => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today’s Outfit" })).toBeVisible();
  await page.evaluate(async () => {
    localStorage.setItem("drippy_configured_location", JSON.stringify({
      type: "manual", name: "Test City", latitude: 12, longitude: 32,
    }));
    await new Promise<void>((resolve, reject) => {
      // The app creates its schema on the initial navigation.
      const request = indexedDB.open("DrippyDB");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const database = request.result;
        const tx = database.transaction(["wardrobe_items", "outfits", "planned_slots"], "readwrite");
        tx.oncomplete = () => { database.close(); resolve(); };
        tx.onerror = () => { database.close(); reject(tx.error); };
        for (const [id, name, category, color] of [
          [1, "Test shirt", "tops", "#FFFFFF"],
          [2, "Test chinos", "bottoms", "#222222"],
        ] as const) {
          tx.objectStore("wardrobe_items").add({ id, name, category, color, imageUrl: "",
            tags: [], season: [], laundryStatus: "clean", favorite: false, createdAt: id });
        }
        tx.objectStore("outfits").add({ id: 1, name: "Existing test look", itemIds: [1, 2],
          tags: [], season: [], favorite: false, createdAt: 1 });
        tx.objectStore("planned_slots").add({ id: 1, day: "Mon", track: "campus",
          topId: 1, bottomId: 2, itemIds: [1, 2], updatedAt: 1 });
      };
    });
    localStorage.removeItem("drippy_inventory_purged_v1");
  });
  await page.reload();
  await expect(page.getByText("Test shirt", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Partial outfit/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("wardrobe.png"), fullPage: true });
  await page.goto("/style?item=1");
  await expect(page.getByLabel("Anchor garment")).toHaveValue("1");
  await expect(page.getByText("Existing test look")).toBeVisible();
  await page.screenshot({ path: info.outputPath("style.png"), fullPage: true });
  await page.goto("/planner");
  await expect(page.getByText("Test shirt", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("planner.png"), fullPage: true });
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Download backup" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("settings.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
});
