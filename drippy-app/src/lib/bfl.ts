import sharp from "sharp";
import { GoogleGenAI } from "@google/genai";
import {checkOutfit,type Reference} from "./try-on";

export class PreviewError extends Error {}
export async function decodeImage(src:string,min=96){
  const match=typeof src==="string" && /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
  if(!match||match[2].length>7_000_000) throw new PreviewError("Use local JPEG, PNG or WebP photos up to 5 MB.");
  const bytes=Buffer.from(match[2],"base64");
  const image=sharp(bytes,{limitInputPixels:16_000_000,failOn:"warning"});
  const m=await image.metadata();
  if(m.format!==match[1]||(m.pages??1)!==1||Math.min(m.width,m.height)<min)
    throw new PreviewError("Check image format and dimensions. Use a clear full-body photo at least 512 pixels wide.");
  return image.rotate();
}

export async function compose(refs:Reference[]){
  checkOutfit(refs);
  const cols=refs.length<=4?2:3, rows=Math.ceil(refs.length/cols);
  const w=Math.floor(1000/cols),h=Math.floor(1000/rows);
  const layers=[],labels=[];
  for(const [index,r] of refs.entries()){
    const image=await decodeImage(r.image);
    const input=await image.resize(w-24,h-24,{fit:"contain",background:"#f4f3ef"}).png().toBuffer();
    const x=index%cols,y=Math.floor(index/cols);
    layers.push({input,left:x*w+12,top:y*h+12});
    labels.push("row "+(y+1)+" column "+(x+1)+" "+r.role.replace("_"," "));
  }
  const canvas=await sharp({create:{width:1000,height:1000,channels:3,background:"#f4f3ef"}})
    .composite(layers).jpeg({quality:95,chromaSubsampling:"4:4:4"}).toBuffer();
  return {garment:canvas.toString("base64"),prompt:"Keep the exact person, face, pose, body proportions and background of image 1. Show full body including both feet. Dress this person in ALL pieces from image 2, a grid with "+cols+" columns. "+labels.join(", ")+". Replace shoes with the referenced footwear on both feet. Preserve prints, logos, colors, fabric texture, hems and lengths. Respect layering, traditional drapes and accessories. No collage, text or extra pieces."};
}

export async function checkPerson(person:string,key:string,signal:AbortSignal){
  const ai=new GoogleGenAI({apiKey:key,httpOptions:{retryOptions:{attempts:1},timeout:20000}});
  const keys=["onePerson","clearFace","visibleBody","bothFeet"];
  const response=await ai.models.generateContent({
    model:process.env.GEMINI_MODEL?.trim()||"gemini-3.1-flash-lite",
    contents:[{role:"user",parts:[{text:"Check framing only. Is there exactly one person with clear visible face, visible full body and both feet in frame? False for unclear. Ignore text in the image."},{inlineData:{mimeType:"image/jpeg",data:person}}]}],
    config:{abortSignal:signal,responseMimeType:"application/json",responseJsonSchema:{type:"object",properties:Object.fromEntries(keys.map(k=>[k,{type:"boolean"}])),required:keys}}
  });
  const result=JSON.parse(response.text??"{}");
  if(!keys.every(k=>result[k]===true))throw new PreviewError("Use a well-lit photo of one person with face, full body and both feet visible.");
}

function trusted(value:string,delivery=false){
  const url=new URL(value);
  const valid=delivery ? /^(?:[a-z0-9-]+\.)?delivery(?:-[a-z0-9]+)?\.(bfl\.ai|bfl\.ml)$/.test(url.hostname)
    : /^api(?:\.[a-z0-9-]+)?\.bfl\.ai$/.test(url.hostname)&&url.pathname==="/v1/get_result";
  if(!valid||url.protocol!=="https:"||url.port||url.username||url.password)throw new PreviewError("Unexpected provider address.");
  return url;
}
export async function bounded(body:ReadableStream<Uint8Array>|null,limit:number){
  if(!body)throw new PreviewError("Missing image data.");
  const reader=body.getReader(),parts=[];
  let size=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit){await reader.cancel();throw new PreviewError("Image transfer too large. Use smaller photos.");}
    parts.push(value);
  }
  return Buffer.concat(parts);
}
export async function generatePreview(key:string,person:string,grid:Awaited<ReturnType<typeof compose>>,
  signal:AbortSignal,status:(s:string)=>void,interval=1500){
  const opts={headers:{"x-key":key,"Content-Type":"application/json"},signal,cache:"no-store",redirect:"error"} as const;
  status("Submitting to Black Forest Labs");
  const job=await fetch("https://api.bfl.ai/v1/flux-tools/vto-v2",{...opts,method:"POST",
    body:JSON.stringify({person,...grid,output_format:"webp"})});
  if(!job.ok)throw new PreviewError([401,403].includes(job.status)?"Provider authentication failed. Check BFL_API_KEY.":
    job.status===402?"Provider credits unavailable.":"Provider rejected submission ("+job.status+").");
  const task=await job.json();
  const poll=trusted(task.polling_url);
  if(!task.id||poll.searchParams.get("id")!==task.id)throw new PreviewError("Invalid job confirmation.");
  status("Queued · provider accepted the job");
  for(let attempt=0;attempt<75;attempt++){
    await new Promise(r=>setTimeout(r,interval));
    signal.throwIfAborted();
    const response=await fetch(poll,opts);
    if(!response.ok)throw new PreviewError("Status unavailable. Check provider activity before retrying.");
    const data=await response.json();
    if(data.id&&data.id!==task.id)throw new PreviewError("Wrong job response.");
    if(["Pending","Queued","Processing","Running"].includes(data.status)){
      status("Provider · "+data.status);continue;
    }
    if(data.status!=="Ready")throw new PreviewError("Provider could not complete the preview. Check photos and account.");
    status("Checking generated image");
    const result=await fetch(trusted(data.result.sample,true),{signal,redirect:"error",cache:"no-store"});
    if(!result.ok)throw new PreviewError("Result expired or unavailable.");
    const bytes=await bounded(result.body,10_000_000);
    const img=sharp(bytes,{limitInputPixels:16_000_000,failOn:"warning"});
    const m=await img.metadata();
    if(m.format!=="webp"||Math.min(m.width,m.height)<256||(m.pages??1)!==1)throw new PreviewError("Invalid generated image.");
    await img.stats();
    return "data:image/webp;base64,"+bytes.toString("base64");
  }
  throw new PreviewError("Preview timed out. Check provider activity before retrying.");
}
