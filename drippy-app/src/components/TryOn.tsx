"use client";
import {useEffect,useRef,useState} from "react";
import Image from "next/image";
import {useLiveQuery} from "dexie-react-hooks";
import {db,type Preview} from "@/lib/db";
import {references,consumePreview} from "@/lib/try-on";
import {lookControl} from "./LookDetails";

function Picture({src,alt}:{src:string;alt:string}){
  return <Image unoptimized src={src} width={400} height={560} className="mx-auto max-h-96 w-full rounded-xl bg-stone-100 object-contain" alt={alt}/>;
}
function Archive(){
  const [index,setIndex]=useState(0);
  const count=useLiveQuery(()=>db.previews.count());
  const saved=useLiveQuery(()=>db.previews.orderBy("id").reverse().offset(index).first(),[index]);
  const [error,setError]=useState("");
  if(!count)return <p>No saved previews on this device.</p>;
  return <div className="space-y-2 border-t pt-3"><h3>Private history · {count}</h3>
    {saved&&<>
      <Picture src={saved.image} alt="Saved try-on"/>
      <p>{saved.names.join(" · ")} · {saved.verified?"Checked by you":"Unverified"}</p>
      <a className={lookControl} href={saved.image} download="drippy-try-on.webp">Download saved</a>
      <button className={lookControl} onClick={async()=>{
        if(!confirm("Delete this saved preview from this device?"))return;
        try{await db.previews.delete(saved.id!);setIndex(0);}catch{setError("Delete failed.");}
      }}>Delete saved preview</button>
    </>}
    <button disabled={!index} className={lookControl} onClick={()=>setIndex(index-1)}>Newer</button>
    <button disabled={index+1>=count} className={lookControl} onClick={()=>setIndex(index+1)}>Older</button>{error}
  </div>;
}
export default function TryOn({ids,missing}:{ids:number[];missing:number}){
  const [selection,setSelection]=useState<number[]>();
  return <div className="rounded-2xl bg-white p-3 text-sm">
    <button className={lookControl} aria-expanded={!!selection} onClick={()=>setSelection(selection?undefined:ids)}>
      {selection?"Close virtual try-on":"Virtual try-on"}</button>
    {selection&&<Session initial={selection} missing={missing}/>}
  </div>;
}
function Session({initial,missing}:{initial:number[];missing:number}){
  const [ids,setIds]=useState(initial);
  const [incomplete,setIncomplete]=useState(missing>0);
  const [person,setPerson]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<Preview>();
  const [saved,setSaved]=useState(false);
  const [consent,setConsent]=useState(false);
  const job=useRef<AbortController|null>(null);
  const request=useRef(0);
  useEffect(()=>()=>{job.current?.abort();},[]);
  const looks=useLiveQuery(()=>db.outfits.toArray());
  const items=useLiveQuery(()=>db.wardrobe_items.bulkGet(ids),[ids]);
  let issue="";
  try{if(items)references(items);}catch(e){issue=(e as Error).message;}
  if(incomplete)issue="This look has missing garments. Choose a complete look.";
  const clear=()=>{setConsent(false);setResult(undefined);setSaved(false);setStatus("");};
  async function upload(file:File){
    const version=++request.current;
    clear();setPerson("");
    try{
      if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5_000_000)throw Error();
      const head=new Uint8Array(await file.slice(0,12).arrayBuffer());
      const format=head[0]===255&&head[1]===216?"image/jpeg":head[0]===137&&head[1]===80?"image/png":
        String.fromCharCode(...head.slice(8))==="WEBP"?"image/webp":"";
      if(format!==file.type)throw Error();
      const reader=new FileReader();
      const src=await new Promise<string>((resolve,reject)=>{
        reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(file);
      });
      const img=new window.Image();img.src=src;await img.decode();
      if(Math.min(img.width,img.height)<512||img.width*img.height>16_000_000)throw Error();
      if(version===request.current)setPerson(src);
    }catch{if(version===request.current)setStatus("Use a valid JPEG, WebP or PNG, 512 px minimum side, up to 5 MB and 16 MP.");}
  }
  async function generate(){
    if(!items||!person||job.current||!consent||issue)return;
    const controller=new AbortController();job.current=controller;
    clear();setBusy(true);setStatus("Preparing request…");
    try{
      const refs=references(items);
      const response=await fetch("/api/vton",{method:"POST",headers:{"Content-Type":"application/json","x-preview-request":crypto.randomUUID()},
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(145000)]),body:JSON.stringify({refs,person,consent:true})});
      const image=await consumePreview(response,setStatus);
      controller.signal.throwIfAborted();
      setResult({image,names:items.map(i=>i!.name),createdAt:Date.now(),verified:false});
      setStatus("Generated preview · inspect every piece, especially both shoes.");
    }catch(e){setStatus(controller.signal.aborted?"Stopped waiting. The provider may still finish and charge.":e instanceof Error?e.message:"Generation failed.");}
    finally{job.current=null;setBusy(false);}
  }
  return <div className="mt-3 space-y-3">
    <p>Visual preview only. Fit, details and identity can change. Reopen to use a changed Studio selection.</p>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <label>Try-on selection<select className="mt-1 w-full rounded-lg border p-2" defaultValue="" onChange={e=>{
        const look=looks?.find(l=>l.id===Number(e.target.value));
        clear();setIds(look?.itemIds??initial);setIncomplete(look?!!look.removedItemCount:missing>0);
      }}><option value="">Current outfit</option>{looks?.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <div className="mt-3 grid grid-cols-3 gap-2">{items?.map(i=>i&&<div className="break-words text-xs" key={i.id}>
        {/^data:image\/(jpeg|png|webp);/.test(i.imageUrl)&&<Picture src={i.imageUrl} alt={"Reference "+i.name}/>}
        {i.name}</div>)}</div>
      {issue&&<p role="alert">{issue}</p>}
      <label className="block">Full-body photo · one person, face and both feet visible
        <input className="block w-full py-2 text-xs" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";if(file)void upload(file);
        }}/></label>
      {person&&<><Picture src={person} alt="Person preview"/>
        <button className={lookControl} onClick={()=>{request.current++;setPerson("");setConsent(false);}}>Remove source photo</button></>}
      <p className="text-xs">Google Gemini checks framing. Black Forest Labs receives the person and outfit. Provider retention and possible training apply. <a className="underline" target="_blank" rel="noreferrer" href="https://bfl.ai/legal/privacy-policy">BFL privacy</a> · <a className="underline" target="_blank" rel="noreferrer" href="https://ai.google.dev/gemini-api/terms">Gemini terms</a>. FLUX VTO starts at $0.0375 plus reference pixels and Gemini usage. Stopping cannot reverse a charge.</p>
      <label className="block"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I have permission and approve sending these photos for one paid preview.</label>
      <button className={lookControl+" mt-2 disabled:opacity-50 enabled:bg-stone-900 enabled:text-white"} disabled={!items||!!issue||!person||!consent} onClick={generate}>{result?"Regenerate preview":"Generate preview"}</button>
    </fieldset>
    {busy&&<button className={lookControl} onClick={()=>job.current?.abort()}>Stop waiting</button>}
    <p role="status">{status}</p>
    {result&&<div className="space-y-2">
      <Picture src={result.image} alt="Generated try-on"/>
      <label className="block"><input type="checkbox" disabled={saved||busy} checked={result.verified} onChange={e=>setResult({...result,verified:e.target.checked})}/> I checked both shoes and every garment against the references.</label>
      <div className="flex flex-wrap gap-2">
        <a className={lookControl} href={result.image} download="drippy-preview.webp">Download preview</a>
        <button className={lookControl} disabled={busy||saved} onClick={async()=>{
          setBusy(true);
          try{await db.previews.add(result);setSaved(true);setStatus("Saved to private history.");}
          catch{setStatus("Could not save locally. Download the preview or free storage.");}finally{setBusy(false);}
        }}>Save preview</button>
        <button className={lookControl} disabled={busy} onClick={clear}>Dismiss preview</button>
      </div>
    </div>}
    <Archive/>
  </div>;
}
