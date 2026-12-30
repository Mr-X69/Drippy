import { test,expect } from "@playwright/test";
import { readFile,writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { cases,packet } from "../scripts/fashion-evaluation/cases.mjs";
import { page as render } from "../scripts/fashion-evaluation/build.mjs";
import { decode,metrics } from "../scripts/fashion-evaluation/responses.mjs";

test("offline blinded review records, exports, resumes and rejects bad imports",async({page},info)=>{
  const data=packet(cases(),"e2e","TEST").publicData;
  const path=info.outputPath("offline.html");
  await writeFile(path,render(data));
  const requests:string[]=[],errors:string[]=[];
  page.on("request",r=>{if(!r.url().startsWith("file:"))requests.push(r.url())});
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL(path).href);
  await expect(page.getByText(/Metadata only/)).toBeVisible();
  await expect(page.locator("article")).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
  for(const side of ["A","B"]) for(const metric of metrics) {
    await page.getByLabel(side+" "+metric,{exact:true}).selectOption(side==="A"?"2":"4");
  }
  await page.getByLabel("Preference").selectOption("B");
  await page.getByLabel("Explanation").fill('Cool, but "too busy"');
  await page.screenshot({path:info.outputPath("review.png"),fullPage:true});
  await page.getByText("Record & next").click();
  await expect(page.getByText(/1 recorded/)).toBeVisible();
  for(const format of ["JSON","CSV"]){
    const event=page.waitForEvent("download");
    await page.getByText("Export "+format).click();
    const download=await event;
    const saved=info.outputPath(download.suggestedFilename());
    await download.saveAs(saved);
    expect(decode(await readFile(saved,"utf8"),format.toLowerCase(),data)).toMatchObject([
      {id:data.cards[0].id,choice:"B",A_coherence:2,B_overall:4},
    ]);
    await page.reload();
    await page.locator("#import").setInputFiles(saved);
    await expect(page.getByText(/1 recorded/)).toBeVisible();
  }
  await page.locator("#import").setInputFiles({name:"invalid.json",mimeType:"application/json",buffer:Buffer.from("[]")});
  await expect(page.getByRole("status")).toContainText("No responses");
  await page.getByText("Previous").click();
  await expect(page.getByLabel("Preference")).toHaveValue("B");
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
});
