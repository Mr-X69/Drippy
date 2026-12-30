// Offline vector fixtures. Opt into exactly one Gemini request per image
// against a local production server with --live (stop on provider failure).
import sharp from "sharp";
import {mkdirSync,writeFileSync} from "node:fs";
import {matte} from "../src/lib/matte.ts";
const shirt="M80 36L113 25Q128 50 143 25L176 36L225 94L185 114L166 91V224H90V91L71 114L31 94Z";
const pants="M73 25H183L193 230H142L128 96L114 230H63Z";
const kurta="M80 26L113 18L128 51L143 18L176 26L213 160L184 171L164 94L185 235H71L92 94L72 171L43 160Z";
const shoe="M40 85H105L127 130L207 151Q233 154 228 192H40Z";
const cases=[
 ["Top","T-shirt","Navy","#162947",shirt,"Solid","plain"],
 ["Bottom","Trousers","Charcoal","#323232",pants,"Solid","formal"],
 ["Bottom","Training shorts","Cobalt","#0047AB","M62 45H194L210 178H134L128 118L122 178H46Z","Stripes","sport"],
 ["Top","Kurta","Maroon","#800020",kurta,"Checks","traditional"],
 ["Footwear","Boots","Tan","#d2b48c",shoe,"Solid","shoe"],
 ["Top","T-shirt","Navy","#142031",shirt,"Stripes","low-light"],
 ["Bottom","Jeans","Denim Blue","#49769E",pants,"Solid","busy"],
 ["Top","Kurta","Teal","#008080",kurta,"Solid","occluded"],
 ["Top",null,"Olive","#596636","M63 58H190V198H63Z","Solid","folded"],
 ["Footwear",null,"Black","#111111",shoe,"Solid","ambiguous"]
];
const dir="evaluation-local/intake-"+Date.now();
mkdirSync(dir,{recursive:true});
const labels=[],predictions=[];
const live=process.argv.includes("--live");
let enabled=live;
for(const [category,subCategory,color,fill,path,pattern,scene] of cases){
  const lines=Array.from({length:12},(_,i)=>'<path stroke="white" stroke-width="4" d="M0 '+20*i+'h256'+(pattern==="Checks"?' M'+20*i+' 0v256':'')+'"/>').join("");
  const fg='<defs><clipPath id="c"><path d="'+path+'"/></clipPath></defs><path fill="'+fill+'" d="'+path+'"/>'+(pattern==="Solid"?"":'<g clip-path="url(#c)">'+lines+'</g>');
  const frame=body=>Buffer.from('<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">'+body+'</svg>');
  const image=await sharp(frame('<rect width="256" height="256" fill="'+(scene==="low-light"?"#333546":"#faf6ef")+'"/>'+(scene==="busy"?'<rect width="80" height="256" fill="red"/>':'')+fg+(scene==="occluded"?'<rect x="60" y="80" width="180" height="80" fill="#999"/>':''))).png().toBuffer();
  const truth=await sharp(frame(fg)).ensureAlpha().raw().toBuffer();
  const pixels=new Uint8ClampedArray(await sharp(image).ensureAlpha().raw().toBuffer());
  const start=performance.now(),samples=matte(pixels,256,256),ms=performance.now()-start;
  let both=0,union=0;
  if(samples)for(let i=3;i<pixels.length;i+=4){if(pixels[i]>127&&truth[i]>127)both++;if(pixels[i]>127||truth[i]>127)union++;}
  const id=labels.length;
  writeFileSync(dir+"/"+id+".png",image);
  labels.push({id,category,subCategory,color,secondaryColor:pattern==="Solid"?null:"White",pattern,scene,material:null,fit:null});
  const row={id,ms,iou:samples?both/union:null};
  if(enabled){
    const t=performance.now();
    const response=await fetch("http://127.0.0.1:3173/api/autotag",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({image:"data:image/png;base64,"+image.toString("base64")})});
    row.latency=performance.now()-t;
    if(!response.ok){enabled=false;console.log("Stopped live at",response.status);}
    else row.prediction=await response.json();
  }
  predictions.push(row);
}
writeFileSync(dir+"/truth.json",JSON.stringify(labels,null,2));
writeFileSync(dir+"/predictions.json",JSON.stringify(predictions,null,2));
const scored=predictions.filter(r=>r.prediction);
console.log(dir,"mask IoU",predictions.map(r=>r.iou?.toFixed(2)??"fallback"),"mask ms",predictions.map(r=>r.ms.toFixed(1)),"live",scored.length);
if(scored.length){
 const normalize=s=>s?.toLowerCase().replace(/[^a-z]/g,"")??"";
 for(const key of ["category","subCategory","color","secondaryColor","pattern","fit","material"]){
   const rows=scored.filter(r=>labels[r.id][key]!==null||key!=="subCategory");
   console.log(key,"exact",rows.filter(r=>normalize(r.prediction[key])===normalize(labels[r.id][key])).length,"of",rows.length,"present",rows.filter(r=>r.prediction[key]).length);
   for(const confidence of ["low","medium","high"]){
     const group=rows.filter(r=>r.prediction.evidence?.[key]?.confidence===confidence);
     if(group.length)console.log(confidence,group.filter(r=>normalize(r.prediction[key])===normalize(labels[r.id][key])).length,group.length);
   }
 }
 console.log("latency",scored.map(r=>Math.round(r.latency)));
}
