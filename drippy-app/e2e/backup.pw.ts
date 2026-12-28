import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("exports data and restores it only after explicit confirmation", async ({ page }, info) => {
  await page.route("**/api.open-meteo.com/**", route => route.abort());
  await page.goto("/");
  await page.getByRole("button",{name:"Add garment",exact:true}).click();
  await page.getByPlaceholder("e.g. Pleated Slate Wool Trousers").fill("Backup test garment");
  await page.getByRole("button",{name:"Add to Wardrobe",exact:true}).click();
  await expect(page.getByRole("button",{name:"Edit Backup test garment"})).toBeVisible();
  await page.goto("/settings");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button",{name:"Download backup"}).click();
  const download = await downloadEvent;
  const path = info.outputPath("synthetic-backup.json");
  await download.saveAs(path);
  const backup = JSON.parse(await readFile(path,"utf8"));
  expect(backup).toMatchObject({version:1, wardrobe:[{name:"Backup test garment"}], outfits:[], slots:[]});

  await page.goto("/");
  await page.getByRole("button",{name:"Edit Backup test garment"}).click();
  await page.getByPlaceholder("e.g. Pleated Slate Wool Trousers").fill("Edited since backup");
  await page.getByRole("button",{name:"Save Changes"}).click();
  await expect(page.getByRole("button",{name:"Edit Edited since backup"})).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel("Preview a backup").setInputFiles(path);
  await expect(page.getByText("1 garments · 0 looks · 0 slots")).toBeVisible();
  await page.screenshot({path:info.outputPath("backup-preview.png")});
  const replace = page.getByRole("button",{name:"Replace wardrobe with this backup"});
  page.once("dialog", dialog => dialog.dismiss());
  await replace.click();
  await page.goto("/");
  await expect(page.getByRole("button",{name:"Edit Edited since backup"})).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("Preview a backup").setInputFiles(path);
  page.once("dialog", dialog => dialog.accept());
  await replace.click();
  await expect(replace).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("button",{name:"Edit Backup test garment"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Edit Edited since backup"})).toHaveCount(0);
});
