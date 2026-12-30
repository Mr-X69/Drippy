import {normalizeCategoryToRole} from "./outfit-engine";
import type {WardrobeItem} from "./db";

export interface Reference {id:number;role:string;image:string}
export function checkOutfit(rows:Reference[]){
  if(!Array.isArray(rows)||rows.length<2||rows.length>8)throw Error("Select two to eight photographed pieces.");
  const ids=new Set<number>();
  for(const row of rows){
    if(!row||!Number.isSafeInteger(row.id)||row.id<1||ids.has(row.id)||
      !["top","bottom","footwear","one_piece","outerwear","accessory"].includes(row.role)||
      typeof row.image!=="string"||!/^data:image\/(png|webp|jpeg);base64,/.test(row.image))
      throw Error("Every selected garment needs a unique ID and local JPEG, PNG or WebP photo. Replace links and placeholders.");
    ids.add(row.id);
  }
  const n=(role:string)=>rows.filter(r=>r.role===role).length;
  if(n("footwear")!==1 || !(n("one_piece")===1&&!n("top")&&!n("bottom")||
    !n("one_piece")&&n("top")===1&&n("bottom")===1))
    throw Error("Include one pair of shoes and either a top and bottom or a one-piece.");
}
export function references(items:(WardrobeItem|undefined)[]){
  const refs=items.map(i=>{
    if(!i||i.isSample)throw Error("A selected piece is missing or a sample.");
    return {id:i.id!,role:normalizeCategoryToRole(i.category,i.subCategory),image:i.imageUrl};
  });
  checkOutfit(refs);
  return refs;
}
export async function consumePreview(response:Response,status:(s:string)=>void){
  if(!response.ok||!response.body) throw Error((await response.json().catch(()=>null))?.error??"Could not start. Check connection and photo sizes.");
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let tail="";
  for(;;){
    const next=await reader.read();
    if(next.done)throw Error("Connection closed before a result. Check provider usage before retrying.");
    const lines=(tail+next.value).split("\n");tail=lines.pop()!;
    for(const line of lines){
      const event=JSON.parse(line);
      if(event.error)throw Error(event.error);
      if(event.status)status(event.status);
      if(event.image){
        if(!/^data:image\/webp;base64,/.test(event.image))throw Error("Invalid result.");
        const image=new Image();image.src=event.image;await image.decode();
        if(Math.min(image.width,image.height)<256)throw Error("Invalid preview dimensions.");
        return image.src;
      }
    }
  }
}
