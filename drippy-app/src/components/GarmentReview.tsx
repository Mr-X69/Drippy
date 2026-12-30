import {useId} from "react";
import { DETAILS, type Attributes, type Detail, type Evidence } from "@/lib/evidence";
import type { Photo } from "@/lib/garment-photo";
import {visionColors} from "@/lib/garment-vision";

export function PhotoReview({photo,current,choose}:{photo?:Photo;current:string;choose:(v:string)=>void}){
  if(!photo)return null;
  const clean=photo.cutout===current;
  return <div className="my-2 rounded-xl bg-stone-100 p-3 text-xs">
    {!photo.cutout ? "Using original · for a cutout, use a plain contrasting backdrop." : <>
      <p>{clean?"Cutout preview · check hems, gaps and prints.":"Original preview"}</p>
      <button type="button" className="py-2 font-semibold underline" onClick={()=>choose(clean?photo.original:photo.cutout!)}>{clean?"Use original":"Use cutout"}</button>
      {clean && <div className="flex flex-wrap gap-2">Approx. foreground bins
        {photo.samples?.map(s=><span key={s.hex}><i className="mr-1 inline-block size-3 rounded-full border" style={{backgroundColor:s.hex}}/>{s.hex} {s.share}%</span>)}
      </div>}
    </>}
  </div>;
}
export function GarmentReview({value,change,evidence,skipSub,color,setColor}:{
  value:Attributes;change:(k:Detail,v:string)=>void;evidence?:Evidence;skipSub?:boolean;color:string;setColor:(s:string)=>void;
}){
  const prefix=useId();
  const pending=Object.entries(evidence??{}).filter(([,e])=>e.source!=="user"&&["unknown","low"].includes(e.confidence));
  return <details className="my-2 min-w-0 rounded-xl border border-stone-200 p-3 text-xs">
    <summary className="cursor-pointer font-medium">Garment details{pending.length>0?" · check "+pending.map(([k])=>k).join(", "):""}</summary>
    <p className="mt-2">Blank means unknown. Check AI estimates against the garment. Only enter confirmed material from a label or your own knowledge.</p>
    {evidence && <p className="my-2">{["name","category","color","occasions"].map(k=>evidence[k]&&k+" "+(evidence[k].source==="user"?"edited":evidence[k].confidence)).filter(Boolean).join(" · ")}</p>}
    <label>Primary shade or finish<select className="block w-full p-2" value={color} onChange={e=>setColor(e.target.value)}>
      {!visionColors.includes(color)&&<option>{color}</option>}{visionColors.map(c=><option key={c}>{c}</option>)}
    </select></label>
    <div className="grid grid-cols-2 gap-2 mt-2">{DETAILS.filter(k=>k!=="secondaryColor"&&(!skipSub||k!=="subCategory")).map(k=>{
      const e=evidence?.[k];
      const label=k==="subCategory"?"Subcategory":k==="material"?"Confirmed material":k==="keywords"?"Tags (comma separated)":k==="seasons"?"Seasons (comma separated)":k.replace(/[A-Z]/g,c=>" "+c.toLowerCase());
      return <label key={k} className="min-w-0">{label}
      <input aria-label={label} aria-describedby={e&&value[k]?prefix+k:undefined} maxLength={100} className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2 py-2" value={value[k]??""} onChange={ev=>change(k,ev.target.value)}/>
      {e && value[k] && <small id={prefix+k} className="block text-stone-600">{e.source==="user"?"Edited":e.source+" · "+e.confidence}</small>}</label>
    })}</div>
  </details>;
}
