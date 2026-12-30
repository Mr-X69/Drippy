import {expect,it} from "vitest";
import {mkdtempSync,rmdirSync,unlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import sharp from "sharp";
import {approvedImage} from "../scripts/fashion-evaluation/images.mjs";

it.each(["png","jpeg","webp"] as const)("bounds and strips %s review images, rejects invalid inputs",async format=>{
  const dir=mkdtempSync(join(tmpdir(),"drippy-review-"));
  const stem="F001-1", file=join(dir,stem+"."+format);
  try {
    expect(await approvedImage(dir,stem)).toBeUndefined();
    writeFileSync(file,"invalid");
    await expect(approvedImage(dir,stem)).rejects.toThrow(/Invalid evaluation image/);
    const bytes=await sharp({create:{width:1200,height:600,channels:3,background:"navy"}})
      .withMetadata().toFormat(format).toBuffer();
    writeFileSync(file,bytes);
    const result=await approvedImage(dir,stem);
    const meta=await sharp(Buffer.from(result!.data.split(",")[1],"base64")).metadata();
    expect(meta).toMatchObject({format:"webp",width:640,height:320});
    expect(meta.exif).toBeUndefined();
    const duplicate=join(dir,stem+".jpg");
    writeFileSync(duplicate,bytes);
    try {await expect(approvedImage(dir,stem)).rejects.toThrow(/Multiple/);}
    finally {unlinkSync(duplicate);}
  } finally {unlinkSync(file);rmdirSync(dir);}
});
