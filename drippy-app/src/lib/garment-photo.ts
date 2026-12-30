import {matte} from "./matte";
export interface Photo {original:string; cutout?:string; samples?:ReturnType<typeof matte>}
// Local file uploads only. Existing image URLs and backup originals are not re-encoded.
export async function processPhoto(file: File): Promise<Photo> {
  if (!file.type.startsWith("image/") || !file.size) throw new Error("Choose a valid image file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose a photo of 20 MiB or less.");
  const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const type=head[0]===255&&head[1]===216?"image/jpeg":head[0]===137&&head[1]===80?"image/png":
    String.fromCharCode(...head.slice(8,12))==="WEBP"?"image/webp":"";
  if(type!==file.type)throw Error("Cannot read this photo. Use JPEG, PNG or WebP.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => { throw new Error("Cannot read this photo. Try a different image."); });
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height || width*height>50_000_000) throw new Error("Invalid photo dimensions.");
    const scale = Math.min(1, 1200 / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot process this photo. Try a smaller image.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL("image/jpeg", 0.85);
    if (!encoded.startsWith("data:image/jpeg;base64,")) throw new Error("Could not encode this photo.");
    try{
      const pixels=context.getImageData(0,0,canvas.width,canvas.height);
      const samples=matte(pixels.data,canvas.width,canvas.height);
      if(samples){
        context.putImageData(pixels,0,0);
        const cutout=canvas.toDataURL("image/webp",.94);
        if(cutout.length<5_000_000)return {original:encoded,cutout,samples};
      }
    }catch{/* Preserve the prepared original on a canvas failure. */}
    return {original:encoded};
  } finally {
    URL.revokeObjectURL(url);
  }
}
