import { lstatSync,readFileSync,existsSync } from "node:fs";
import { join } from "node:path";

// Only exact fixture filenames inside the dedicated opt-in folder are read.
// Decode then re-encode so source bytes, EXIF and GPS never reach the packets.
export async function approvedImage(folder,stem) {
  if (!/^F\d{3}-[1-9]\d*$/.test(stem)) throw Error("Invalid fixture identifier");
  if(!existsSync(folder)) return;
  if(!lstatSync(folder).isDirectory()) throw Error("Use a regular approved-images directory");
  const formats=["png","jpg","jpeg","webp"].filter(ext=>existsSync(join(folder,stem+"."+ext)));
  if(!formats.length) return;
  if(formats.length!==1) throw Error("Multiple files for "+stem);
  const ext=formats[0], path=join(folder,stem+"."+ext);
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.size>8*1024*1024) throw Error("Use a regular file up to 8 MiB for "+stem);
  const {default:sharp}=await import("sharp");
  try {
    const photo=sharp(readFileSync(path),{limitInputPixels:24_000_000,failOn:"warning"});
    const m=await photo.metadata();
    if(m.format!==(ext==="jpg"?"jpeg":ext) || (m.pages??1)!==1 || !m.width || !m.height)
      throw Error("Expected one still image matching its extension");
    const bytes=await photo.rotate().resize(640,640,{fit:"inside",withoutEnlargement:true})
      .webp({quality:82}).toBuffer();
    if(bytes.length>400000) throw Error("Simplify the background or resize the image");
    return {path:stem+"."+ext,data:"data:image/webp;base64,"+bytes.toString("base64")};
  } catch(error) {
    throw Error("Invalid evaluation image "+stem+"."+ext+" — "+error.message);
  }
}
