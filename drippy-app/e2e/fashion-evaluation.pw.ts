import { test,expect } from "@playwright/test";
import { readFile,writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { cases,packet } from "../scripts/fashion-evaluation/cases.mjs";
import { page as render } from "../scripts/fashion-evaluation/build.mjs";
import { decode,metrics } from "../scripts/fashion-evaluation/responses.mjs";
import sharp from "sharp";
import { approvedImage } from "../scripts/fashion-evaluation/images.mjs";

test("offline cards only show images for fully illustrated pairs",async({page},info)=>{
  const row=cases()[0],dir=info.outputDir;
  const path=info.outputPath("images.html");
  await sharp({create:{width:12,height:12,channels:3,background:"purple"}}).png().toFile(info.outputPath("F001-1.png"));
  const image=await approvedImage(dir,"F001-1");
  const images:Record<string,string>={};
  for(const candidate of row.candidates) for(const id of candidate.ids) images[row.id+"/"+id]=image!.data;
  const show=async()=>{
    await writeFile(path,render(packet([row],"smoke","TEST",images).publicData));
    await page.goto(pathToFileURL(path).href);
  };
  await show();
  await expect(page.getByText("Image-assisted review")).toBeVisible();
  for(const article of await page.locator("article").all()){
    await expect(article.locator("img").first()).toHaveJSProperty("naturalWidth",12);
  }
  delete images[Object.keys(images)[0]];
  await show();
  await expect(page.getByText(/Metadata only/)).toBeVisible();
  await expect(page.locator("article img")).toHaveCount(0);
});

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
