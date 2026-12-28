import {test, expect, type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";

async function download(page: Page) {
  const event = page.waitForEvent("download");
  await page.getByRole("button",{name:"Download backup"}).click();
  return JSON.parse(await readFile(await (await event).path(),"utf8"));
}

async function preview(page: Page, value: unknown) {
  await page.getByLabel("Preview a backup").setInputFiles({
    name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value)),
  });
}

test.beforeEach(async ({page}) => {
  await page.route("**/api.open-meteo.com/**",r=>r.abort());
  await page.goto("/");
  await page.getByText("Add garments to get your first outfit.").waitFor();
});

test("cancel or confirm a locked role change, reject damaged backups and restore the valid download", async ({page}) => {
  await page.evaluate(()=>new Promise<void>((resolve,reject)=>{
    localStorage.setItem("drippy_configured_location",JSON.stringify({type:"manual",name:"Test",latitude:12,longitude:32}));
    const req=indexedDB.open("DrippyDB");
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction(["wardrobe_items","outfits","planned_slots"],"readwrite");
      tx.oncomplete=()=>{db.close();resolve()};
      tx.onabort=()=>reject(tx.error);
      const photo=document.createElement("canvas").toDataURL();
      ["tops","bottoms","shoes"].forEach((category,i)=>tx.objectStore("wardrobe_items").add({
        id:i+1,name:"Piece "+(i+1),category,createdAt:i,color:"Black",tags:[],season:[],favorite:false,imageUrl:photo+"#"+i,
      }));
      tx.objectStore("planned_slots").add({id:1,day:"Mon",track:"campus",topId:1,bottomId:2,footwearId:3,itemIds:[1,2,3],isLocked:true,updatedAt:1});
      tx.objectStore("outfits").add({id:1,name:"Original",itemIds:[1,2,3],tags:[],season:[],favorite:false,createdAt:1});
    };
  }));
  await page.goto("/settings");
  const original=await download(page);
  const replace=page.getByRole("button",{name:"Replace wardrobe with this backup"});
  for(const [field,bad] of Object.entries({pattern:42,occasion:[],brand:2,occasions:"daily"})){
    const broken=structuredClone(original);
    broken.wardrobe[0][field]=bad;
    broken.wardrobe[0].imageUrl="";
    broken.location=null;
    await preview(page,broken);
    await expect(page.getByText(new RegExp("Garment #1.*"+field+" must"))).toBeVisible();
    await expect(replace).toHaveCount(0);
  }
  expect(await download(page)).toEqual(original);
  await page.goto("/style");
  await expect(page.getByAltText("Piece 1")).toBeVisible();
  for(const accept of [false,true]){
    await page.goto("/");
    await page.getByRole("button",{name:"Edit Piece 1"}).click();
    const sheet=page.getByRole("dialog");
    await sheet.getByRole("button",{name:"Bottom",exact:true}).click();
    let message="";
    page.once("dialog",async dialog=>{message=dialog.message();await (accept?dialog.accept():dialog.dismiss());});
    await sheet.getByRole("button",{name:"Save Changes"}).click();
    await expect.poll(()=>message).toMatch(/Mon campus.*top.*locked/);
    if(accept) await expect(sheet).toHaveCount(0);
    else await page.keyboard.press("Escape");
    await page.goto("/settings");
    const current=await download(page);
    if(!accept) expect(current).toEqual(original);
    else {
      expect(current.slots[0]).toMatchObject({bottomId:2,footwearId:3,itemIds:[2,3],isLocked:true});
      expect(current.slots[0].topId).toBeUndefined();
      expect(current.wardrobe[0].category).toBe("bottoms");
      expect(current.wardrobe[0].imageUrl).toBe(original.wardrobe[0].imageUrl);
      expect(current.outfits).toEqual(original.outfits);
      await preview(page,current);
      await expect(replace).toBeVisible();
      await preview(page,original);
      await expect(page.getByLabel("Preview a backup")).toBeEnabled();
      page.once("dialog",d=>d.accept());
      await replace.click();
      await expect(replace).toHaveCount(0);
      expect(await download(page)).toEqual(original);
    }
  }
});

test("Add and Edit reject corrupt files and resize a phone photo with color and aspect ratio intact", async ({page}) => {
  let requests=0;
  await page.route("**/api/autotag",r=>{
    requests++;
    return r.fulfill({json:{name:"Photo shirt",category:"Top",color:"White",occasions:[],uncertain:false}});
  });
  await page.getByRole("button",{name:"Add garment",exact:true}).click();
  const sheet=page.getByRole("dialog");
  const input=sheet.locator('input[type="file"]').first();
  const invalid={name:"broken.jpg",mimeType:"image/jpeg",buffer:Buffer.from("invalid")};
  async function uploadPhone(tone:string) {
    return input.evaluate(async (el:HTMLInputElement,color)=>{
      const canvas=document.createElement("canvas");
      canvas.width=3024;canvas.height=4032;
      const ctx=canvas.getContext("2d")!;
      ctx.fillStyle=color;ctx.fillRect(0,0,3024,4032);
      // Detailed bands outside the center swatch make size comparisons meaningful.
      const band=ctx.createImageData(3024,512);
      let seed=19;
      for(let i=0;i<band.data.length;i+=4){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        band.data[i]=seed>>>24;band.data[i+1]=seed>>>16&255;band.data[i+2]=seed>>>8&255;band.data[i+3]=255;
      }
      ctx.putImageData(band,0,0);
      const blob=await new Promise<Blob>(resolve=>canvas.toBlob(b=>resolve(b!),"image/jpeg",.92));
      const dt=new DataTransfer();
      dt.items.add(new File([blob],"phone.jpg",{type:"image/jpeg"}));
      el.files=dt.files;el.dispatchEvent(new Event("change",{bubbles:true}));
      return blob.size;
    },tone);
  }
  await input.setInputFiles(invalid);
  await expect(sheet.getByText(/Cannot read this photo/)).toBeVisible();
  expect(requests).toBe(0);
  await uploadPhone("#204060");
  await expect(sheet.getByText(/review the suggested/i)).toBeVisible();
  const original=await sheet.getByAltText("Garment Preview").getAttribute("src");
  await sheet.getByRole("button",{name:"Add to Wardrobe",exact:true}).click();
  await page.getByRole("button",{name:"Edit Photo shirt"}).click();
  await input.setInputFiles(invalid);
  await expect(sheet.getByText(/Cannot read this photo/)).toBeVisible();
  const photo=sheet.locator("img").first();
  await expect(photo).toHaveAttribute("src",original!);
  const bytes=await uploadPhone("#bc5030");
  await expect(photo).not.toHaveAttribute("src",original!);
  await sheet.getByRole("button",{name:"Save Changes"}).click();
  await expect(sheet).toHaveCount(0);
  await page.goto("/settings");
  const data=await download(page);
  const size=Buffer.byteLength(JSON.stringify(data));
  expect(size).toBeLessThan(bytes);
  const result=await page.evaluate(async src=>{
    const image=new Image();image.src=src;await image.decode();
    const ctx=document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(image,-450,-600);
    return {width:image.width,height:image.height,rgb:Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3)};
  },data.wardrobe[0].imageUrl);
  expect([result.width,result.height]).toEqual([900,1200]);
  result.rgb.forEach((value,i)=>expect(Math.abs(value-[188,80,48][i])).toBeLessThan(6));
  console.log("Phone JPEG bytes, backup bytes, center RGB",bytes,size,result.rgb);
});
