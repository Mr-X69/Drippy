import { bounded,checkPerson,compose,decodeImage,generatePreview,PreviewError } from "@/lib/bfl";
import {checkOutfit} from "@/lib/try-on";

export const maxDuration=150;
// A single-user local server. Do not expose a billable relay to the Internet.
let busy=false;
const recentlyStarted=new Map<string,number>();
export async function POST(req:Request){
  const origin=req.headers.get("origin");
  const error=(message:string,status:number)=>Response.json({error:message},{status});
  if(!origin||!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)||
    new URL(origin).host!==req.headers.get("host")||req.headers.get("content-type")!=="application/json")
    return error("Try-on requires a local Drippy session.",403);
  const key=process.env.BFL_API_KEY?.trim();
  const gemini=process.env.GEMINI_API_KEY||process.env.GOOGLE_API_KEY||process.env.GOOGLE_GENAI_API_KEY;
  if(!key||!gemini)return error("Try-on needs BFL_API_KEY and a Gemini key on this server. No photos were sent to providers.",503);
  if(process.env.DRIPPY_PERSON_CHECKS!=="paid")return error("Person checks are off. Confirm paid Gemini data handling before enabling previews.",503);
  const id=req.headers.get("x-preview-request")??"";
  if(!/^[a-f0-9-]{36}$/.test(id))return error("Missing request identifier.",400);
  for(const [k,t] of recentlyStarted)if(t<Date.now())recentlyStarted.delete(k);
  if(busy||recentlyStarted.has(id))return error("Already submitted. Check the active job.",409);
  busy=true;
  const cancel=new AbortController();
  const signal=AbortSignal.any([req.signal,cancel.signal,AbortSignal.timeout(140000)]);
  const stream=new ReadableStream({
    async start(controller){
      const emit=(event:object)=>{if(!cancel.signal.aborted)controller.enqueue(new TextEncoder().encode(JSON.stringify(event)+"\n"));};
      const status=(status:string)=>emit({status});
      try{
        const data=JSON.parse((await bounded(req.body,20_000_000)).toString());
        if(data.consent!==true)throw new PreviewError("Consent required.");
        checkOutfit(data.refs);
        status("Preparing references");
        const photo=await decodeImage(data.person,512);
        const person=(await photo.resize({width:1000,height:1500,fit:"inside",withoutEnlargement:true}).jpeg({quality:94}).toBuffer()).toString("base64");
        const grid=await compose(data.refs);
        status("Checking full-body framing with Gemini");
        await checkPerson(person,gemini,signal);
        signal.throwIfAborted();
        recentlyStarted.set(id,Date.now()+600000);
        const image=await generatePreview(key,person,grid,signal,status);
        emit({image});
      }catch(e){
        emit({error:signal.aborted?"Timed out or stopped. Provider charges may still apply.":e instanceof PreviewError?e.message:"Could not validate the photos or contact the provider. Check provider activity before retrying."});
      }finally{
        busy=false;
        if(!cancel.signal.aborted)controller.close();
      }
    },
    cancel(){cancel.abort();}
  });
  return new Response(stream,{headers:{"Content-Type":"application/x-ndjson","Cache-Control":"private, no-store","X-Accel-Buffering":"no"}});
}
