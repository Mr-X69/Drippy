import { expect, test, type Page } from "@playwright/test";

const namePlaceholder = "e.g. Pleated Slate Wool Trousers";
const suggestion = (name: string) => ({ name, category: "Top", color: "White",
  occasions: ["College Casual"], uncertain: false, subCategory: "Shirt", pattern: "Solid" });
const gate = () => { let release!: () => void; const wait = new Promise<void>(resolve => { release = resolve; }); return { wait, release }; };

async function photo(page: Page, name: string, color = "#285948") {
  const encoded = await page.evaluate(tone => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 40;
    const context = canvas.getContext("2d")!;
    context.fillStyle = tone;
    context.fillRect(0, 0, 40, 40);
    return canvas.toDataURL("image/png").split(",")[1];
  }, color);
  return { name: name + ".png", mimeType: "image/png", buffer: Buffer.from(encoded, "base64") };
}

async function garments(page: Page) {
  return page.evaluate(() => new Promise<{ name: string; category: string; imageUrl: string; color: string; subCategory?: string }[]>((resolve, reject) => {
    const req = indexedDB.open("DrippyDB");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const database = req.result;
      const query = database.transaction("wardrobe_items").objectStore("wardrobe_items").getAll();
      query.onsuccess = () => { database.close(); resolve(query.result); };
      query.onerror = () => { database.close(); reject(query.error); };
    };
  }));
}

const open = (page: Page) => page.getByRole("button", { name: "Add garment", exact: true }).click();
const input = (page: Page) => page.locator('#single-garment-form input[type=file]').first();

test.beforeEach(async ({ page }) => {
  await page.route("**/api.open-meteo.com/**", route => route.abort());
  await page.goto("/");
});

test("validates suggestions, persists edits, and starts each new form blank", async ({ page }, info) => {
  await page.route("**/api/autotag", route => route.fulfill({ json: suggestion("Cotton shirt") }));
  await open(page);
  const field = page.getByPlaceholder(namePlaceholder);
  await expect(field).toHaveValue("");
  await input(page).setInputFiles(await photo(page, "shirt"));
  await expect(field).toHaveValue("Cotton shirt");
  await expect(page.getByText("Review the suggested garment details before saving.")).toBeVisible();
  await page.screenshot({path: info.outputPath("intake.png")});
  await page.getByRole("button", { name: "Add to Wardrobe", exact: true }).click();
  await expect.poll(() => garments(page)).toMatchObject([{ name: "Cotton shirt", category: "tops", color: "#FFFFFF", subCategory: "Shirt", imageUrl: expect.stringMatching(/^data:image/) }]);
  const original = (await garments(page))[0].imageUrl;
  await page.reload();
  const card = page.getByRole("article").filter({hasText:"Cotton shirt"});
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator("img")).toHaveAttribute("src", original);
  await page.getByRole("button", { name: "Edit Cotton shirt" }).click();
  await expect(field).toHaveValue("Cotton shirt");
  await expect(page.getByPlaceholder("e.g. Tailoring / Knitwear")).toHaveValue("Shirt");
  await field.fill("Edited shirt");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect.poll(() => garments(page)).toMatchObject([{name: "Edited shirt", imageUrl: original}]);
  await open(page);
  await expect(field).toHaveValue("");
  await expect(page.getByAltText("Garment Preview")).toHaveCount(0);
});

test("cancels analysis and discards an old response after closing and reopening", async ({ page }) => {
  const holds = [gate(), gate()];
  let requests = 0;
  await page.route("**/api/autotag", async route => {
    const index = requests++;
    await holds[index].wait;
    await route.fulfill({ json: suggestion("Stale suggestion") }).catch(() => {});
  });
  await open(page);
  const file = await photo(page, "pending");
  await input(page).setInputFiles(file);
  await expect.poll(() => requests).toBe(1);
  const cancelled = page.waitForEvent("requestfailed", request => request.url().endsWith("/api/autotag"));
  await page.getByRole("button", { name: "Cancel AI analysis" }).click();
  await cancelled;
  await expect(page.getByRole("alert").filter({hasText:"cancelled"})).toBeVisible();
  holds[0].release();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => requests).toBe(2);
  const closed = page.waitForEvent("requestfailed", request => request.url().endsWith("/api/autotag"));
  await page.getByRole("button", { name: "Close modal" }).click();
  await closed;
  await open(page);
  const field = page.getByPlaceholder(namePlaceholder);
  holds[1].release();
  await expect(field).toHaveValue("");
  await expect(page.getByText(/review the suggested/i)).toHaveCount(0);
});

test("keeps the same photo for manual entry and retries after error or invalid data", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/autotag", route => {
    requests++;
    if (requests === 1) return route.fulfill({ status: 503, json: { error: "Synthetic provider unavailable" } });
    return route.fulfill({ json: requests === 2 ? { ...suggestion("Invalid"), category: "Alien" } : suggestion("Retry result") });
  });
  await open(page);
  await input(page).setInputFiles(await photo(page, "retry"));
  await expect(page.getByRole("alert").filter({hasText:"Synthetic provider unavailable"})).toBeVisible();
  const preview = page.getByAltText("Garment Preview");
  const src = await preview.getAttribute("src");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("alert").filter({hasText:"Invalid suggestion"})).toBeVisible();
  await expect(page.getByText(/review the suggested/i)).toHaveCount(0);
  const field = page.getByPlaceholder(namePlaceholder);
  await field.fill("Manual name");
  await expect(page.getByRole("button", { name: "Add to Wardrobe", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText(/review the suggested/i)).toBeVisible();
  await expect(field).toHaveValue("Manual name");
  await expect(preview).toHaveAttribute("src", src!);
  await page.getByRole("button", { name: "Add to Wardrobe", exact: true }).click();
  await expect.poll(() => garments(page)).toMatchObject([{ name: "Manual name", imageUrl: src }]);
});

test("limits bulk analysis to two requests and supports removal and retry", async ({ page }) => {
  const holds = [gate(), gate(), gate()];
  let requests = 0;
  const payloads: string[] = [];
  await page.route("**/api/autotag", async route => {
    const index = requests++;
    payloads.push(route.request().postDataJSON().image);
    if (index < 3) await holds[index].wait;
    if (index === 0) await route.fulfill({ status: 429, json: {error: "Synthetic rate limit"} });
    else await route.fulfill({ json: suggestion(index === 3 ? "Retried garment" : "Analyzed " + index) });
  });
  await open(page);
  await page.getByRole("button", { name: "Bulk Upload" }).click();
  await page.locator('input[type=file][multiple]').setInputFiles(await Promise.all(
    ["#253b51","#975930","#7b8790"].map((color,i) => photo(page,"piece"+i,color))));
  await expect.poll(() => requests).toBe(2);
  await expect(page.getByRole("button", {name:"Add 3 Pieces to Wardrobe"})).toBeDisabled();
  holds[0].release();
  await expect.poll(() => requests).toBe(3);
  await expect(page.getByText(/Synthetic rate limit/)).toBeVisible();
  holds[1].release();
  holds[2].release();
  await expect(page.getByPlaceholder("Garment Name").nth(2)).toHaveValue("Analyzed 2");
  await page.getByTitle("Remove Piece").nth(1).click();
  await page.getByRole("button", { name: "Retry", exact: true }).last().click();
  await expect(page.getByPlaceholder("Garment Name").first()).toHaveValue("Retried garment");
  expect(payloads[3]).toBe(payloads[0]);
  expect(new Set(payloads.slice(0,3)).size).toBe(3);
  await page.getByRole("button", {name:"Add 2 Pieces to Wardrobe"}).click();
  await expect.poll(async () => (await garments(page)).map(item => item.name)).toEqual(["Retried garment", "Analyzed 2"]);
  await expect(page.locator("#my-wardrobe + section")).toContainText("Showing 2 pieces");
});

test("corrects suggested colors and persists both through edit", async ({page}, info) => {
  await page.route("**/api/autotag", route => route.fulfill({json: {
    ...suggestion("Striped shirt"), secondaryColor: "Rust", pattern: "Stripes", uncertain: true,
  }}));
  await open(page);
  await input(page).setInputFiles(await photo(page, "stripes"));
  const secondary = page.getByLabel("Secondary color");
  await expect(secondary).toHaveValue("Rust");
  const swatch = (name: string) => page.getByRole("button", {name, exact:true});
  await swatch("White").click();
  await swatch("Navy").click();
  await secondary.selectOption("Cream");
  await secondary.evaluate(el => el.scrollIntoView({block:"center"}));
  await page.screenshot({path:info.outputPath("colour.png")});
  await swatch("Add to Wardrobe").click();
  await expect.poll(() => garments(page)).toMatchObject([{color:"#1B263B",secondaryColor:"Cream",pattern:"Stripes"}]);
  await page.reload();
  await swatch("Edit Striped shirt").click();
  await expect(secondary).toHaveValue("Cream");
  await page.getByRole("button", {name:/Navy.*#1B263B/i}).click();
  await swatch("Cobalt").click();
  await secondary.selectOption("White");
  await swatch("Save Changes").click();
  await expect.poll(() => garments(page)).toMatchObject([{color:"#0047AB",secondaryColor:"White",imageUrl:expect.stringMatching(/^data:image/)}]);
});
