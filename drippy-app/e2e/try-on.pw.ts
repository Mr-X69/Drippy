import {test,expect} from "@playwright/test";
import sharp from "sharp";

test("cutout, corrections, re-analysis and reload keep real sources",async({page},info)=>{
  await page.route("**/api.open-meteo.com/**",r=>r.abort());
  await page.goto("/");
  const garment=await sharp(Buffer.from('<svg width="640" height="800"><rect width="640" height="800" fill="white"/><path d="M120 140L320 80L520 140L560 350L470 390L440 290L460 720H180L200 290L170 390L80 350Z" fill="navy"/></svg>')).png().toBuffer();
  let calls=0;
  await page.route("**/api/autotag",async r=>{
    calls++;
    expect(r.request().postDataJSON().image).toMatch(/^data:image\/webp/);
    await r.fulfill({json:{name:"Kurta",category:"Top",color:"Navy",uncertain:true,occasions:["Fest / Traditional"],
      inferredMaterial:"silk",fit:"Relaxed",sleeves:"Long sleeves",pattern:"Checks",patternScale:"fine",
      evidence:{inferredMaterial:{confidence:"low",source:"inferred"}}}});
  });
  await page.getByRole("button",{name:"Add garment",exact:true}).click();
  const t=Date.now();
  await page.locator('#single-garment-form input[type=file]').first().setInputFiles({name:"kurta.png",mimeType:"image/png",buffer:garment});
  await expect(page.getByText(/Cutout preview/)).toBeVisible();
  console.log("Upload to cutout ms",Date.now()-t);
  await page.getByText(/Garment details · check/).click();
  await page.getByLabel("Confirmed material",{exact:true}).fill("Linen");
  await page.getByLabel("fit",{exact:true}).fill("Boxy");
  await page.screenshot({path:info.outputPath("garment-review.png"),fullPage:true});
  const start=Date.now();
  await page.getByRole("button",{name:"Add to Wardrobe",exact:true}).click();
  await expect(page.getByRole("button",{name:"Edit Kurta"})).toBeVisible();
  console.log("Save to visible card ms",Date.now()-start);
  await page.reload();
  await page.getByRole("button",{name:"Edit Kurta"}).click();
  await page.getByRole("button",{name:/Send to Gemini/}).click();
  await expect(page.getByRole("button",{name:/Use fit/})).toBeVisible();
  await page.getByText(/Garment details · check/).click();
  await expect(page.getByLabel("Confirmed material",{exact:true})).toHaveValue("Linen");
  await expect(page.getByLabel("fit",{exact:true})).toHaveValue("Boxy");
  await page.getByRole("button",{name:"Use original"}).click();
  await expect(page.getByText("Original preview")).toBeVisible();
  expect(calls).toBe(2);
});

test("saved outfit to consent, provider failure, retry, verified output, private history and deletion",async({page},info)=>{
  await page.route("**/api.open-meteo.com/**",r=>r.abort());
  await page.goto("/style");
  await expect(page.getByRole("heading",{name:"Style Lab"})).toBeVisible();
  const colors=["red","blue","green","orange"];
  const images=await Promise.all(colors.map(async background=>"data:image/webp;base64,"+(await sharp({create:{width:512,height:720,channels:3,background}}).webp().toBuffer()).toString("base64")));
  await page.evaluate(imgs=>new Promise<void>((resolve,reject)=>{
    const q=indexedDB.open("DrippyDB");
    q.onsuccess=()=>{
      const db=q.result,tx=db.transaction(["wardrobe_items","outfits"],"readwrite");
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
      for(const [i,category] of ["tops","bottoms","shoes"].entries())tx.objectStore("wardrobe_items").add({id:i+1,name:["Kurta","Churidar","Juttis"][i],category,color:"White",tags:[],season:[],favorite:false,createdAt:i,imageUrl:imgs[i]});
      tx.objectStore("outfits").add({name:"Festival",itemIds:[1,2,3],season:[],tags:[],favorite:false,createdAt:1});
    };
  }),images);
  let calls=0;
  await page.route("**/api/vton",async r=>{
    const {refs,consent}=r.request().postDataJSON();
    expect(consent).toBe(true);
    expect(refs.map((x:{image:string})=>x.image)).toEqual(images.slice(0,3));
    calls++;
    await r.fulfill({contentType:"application/x-ndjson",body:JSON.stringify({status:"Queued"})+"\n"+JSON.stringify(calls===1?{error:"Provider unavailable"}:{image:images[3]})+"\n"});
  });
  await page.reload();
  const button=(name:string)=>page.getByRole("button",{name,exact:true});
  await button("Virtual try-on").click();
  await page.getByLabel("Try-on selection").selectOption({label:"Festival"});
  await page.getByLabel(/Full-body photo/).setInputFiles({name:"test.webp",mimeType:"image/webp",buffer:Buffer.from(images[1].split(",")[1],"base64")});
  await expect(page.getByAltText("Person preview")).toBeVisible();
  await expect(button("Generate preview")).toBeDisabled();
  expect(calls).toBe(0);
  const consent=page.getByLabel(/I have permission/);
  await consent.check();await button("Generate preview").click();
  await expect(page.getByText("Provider unavailable")).toBeVisible();
  await expect(button("Save preview")).toHaveCount(0);
  await consent.check();await button("Generate preview").click();
  await expect(page.getByAltText("Generated try-on")).toHaveAttribute("src",images[3]);
  await page.getByLabel(/I checked both shoes/).check();
  await button("Save preview").click();
  await expect(page.getByAltText("Saved try-on")).toBeVisible();
  await button("Remove source photo").click();
  await expect(page.getByAltText("Person preview")).toHaveCount(0);
  const downloaded=page.waitForEvent("download");
  await page.getByText("Download preview").click();expect((await downloaded).suggestedFilename()).toMatch(/webp$/);
  await page.reload();
  await button("Virtual try-on").click();
  await expect(page.getByText(/Checked by you/)).toBeVisible();
  await expect(page.getByAltText("Person preview")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(info.project.use.viewport!.width);
  page.once("dialog",d=>d.accept());
  await button("Delete saved preview").click();
  await expect(page.getByText("No saved previews on this device.")).toBeVisible();
  expect(calls).toBe(2);
});
