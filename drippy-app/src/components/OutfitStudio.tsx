"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db, saveLook, setFullPlanOutfit, type DayOfWeek } from "@/lib/db";
import { generateDeterministicOutfit, normalizeCategoryToRole, type OutfitOccasion } from "@/lib/outfit-engine";
import { getLiveWeather, type WeatherData } from "@/lib/weather";
import { getNeutralPlaceholder } from "@/lib/placeholders";

const days: DayOfWeek[] = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const control = "rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white text-stone-900";
export default function OutfitStudio({ home = false, initialAnchorId = 0 }: {
  home?: boolean;
  initialAnchorId?: number;
}) {
  const items = useLiveQuery(() => db.wardrobe_items.toArray());
  const looks = useLiveQuery(() => db.outfits.reverse().toArray());
  const slots = useLiveQuery(() => db.planned_slots.toArray());
  const [anchor, setAnchor] = useState(initialAnchorId);
  const [mode, setMode] = useState<"everyday"|"creative">("everyday");
  const [occasion, setOccasion] = useState<OutfitOccasion>("casual");
  const [locks,setLocks] = useState<number[]>([]);
  const [history,setHistory] = useState<number[][]>([]);
  const [weather,setWeather] = useState<WeatherData|null>(null);
  const [message,setMessage] = useState("");
  const [day,setDay] = useState<DayOfWeek>("Mon");
  useEffect(() => {
    let active = true;
    getLiveWeather().then(value => { if(active) setWeather(value); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const result = useMemo(() => generateDeterministicOutfit({inventory:items ?? [],occasion,mode,weather,
    requiredItemIds:Array.from(new Set([...locks,...(anchor ? [anchor] : [])])),previousOutfits:history}),[items,occasion,mode,weather,anchor,locks,history]);
  const fit = result.outfit;
  if (!items) return <p className="p-5">Loading wardrobe…</p>;
  const ids = fit?.pieces.flatMap(p => p.item.id ?? []) ?? [];
  async function act(work: () => Promise<unknown>, success: string) {
    try { await work(); setMessage(success); } catch(error) { setMessage(error instanceof Error ? error.message : "Could not save changes."); }
  }
  return <section className="space-y-4 rounded-3xl border border-stone-200 bg-[#f5f2eb] p-4">
    <h1 className="font-serif text-3xl">{home ? "Today’s Outfit" : "Style Lab"}</h1>
    <div className="flex flex-wrap gap-2">
      <select className={control} aria-label="Recommendation mode" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="everyday">Everyday</option><option value="creative">Creative</option></select>
      <select className={control} aria-label="Occasion" value={occasion} onChange={e=>setOccasion(e.target.value as OutfitOccasion)}>{["casual","college","smart_casual","work","formal","dinner","gym","outing"].map(o=><option key={o} value={o}>{o === "smart_casual" ? "Smart casual" : o}</option>)}</select>
      {!home && <select className={control+" max-w-full"} aria-label="Anchor garment" value={anchor} onChange={e=>{setAnchor(Number(e.target.value));setLocks([]);}}><option value={0}>Any anchor garment</option>{items.filter(i=>i.laundryStatus!=="in_wash").map(i=><option key={i.id} value={i.id}>{i.name}</option>)}</select>}
    </div>
    {fit ? <><div className="grid grid-cols-2 gap-3">{fit.pieces.map(({item,role})=><div className="rounded-xl bg-white p-2" key={item.id}>
      <Image unoptimized src={item.imageUrl || getNeutralPlaceholder(item.category,item.color)} alt={item.name} width={150} height={170} className="aspect-[4/5] w-full rounded-lg object-contain"/>
      <small>{role.replace("_"," ")}</small><p>{item.name}</p>
      {!home && <label><input type="checkbox" checked={locks.includes(item.id!)} onChange={e=>setLocks(e.target.checked?[...locks,item.id!]:locks.filter(i=>i!==item.id))}/> Lock</label>}
    </div>)}</div><p className="text-sm">{fit.reasoning}</p>{fit.isPartial && <p className="font-medium">Partial outfit · {fit.missingExplanation}</p>}
    <div className="flex flex-wrap gap-2"><button className={control} onClick={()=>{setHistory(h=>[...h.slice(-15),ids]);setMessage("");}}> {home ? "Random Match" : "Try another combination"}</button>
    <button className={control} onClick={()=>act(()=>saveLook({name:fit.pieces.map(p=>p.item.name).join(" + "), itemIds:ids,tags:[mode],occasion,season:[],favorite:false,createdAt:Date.now()}),"Look saved.")}>Save look</button></div></>:<p>{result.error}</p>}
    {fit && history.some(prior => prior.length === ids.length && prior.every(id => ids.includes(id))) &&
      <p className="text-sm">No unused compatible combination was found with the current settings.</p>}
    {!!locks.length && <button className={control} onClick={()=>setLocks([])}>Unlock all pieces</button>}
    {home ? <Link className="block underline" href="/planner">Weekly planner · {slots?.filter(s=>s.itemIds.length).length ?? 0} planned slots</Link> :
    <section className="space-y-2"><h2 className="text-xl font-serif">Saved looks</h2>{!looks?.length && <p>Your saved combinations will appear here.</p>}
    {looks?.map(look=><details className="rounded-xl bg-white p-3" key={look.id}><summary>{look.name}</summary>
      <ul>{look.itemIds.map(id=><li key={id}>{items.find(i=>i.id===id)?.name ?? "Missing garment"}</li>)}</ul>
      <select className={control} aria-label="Planner day" value={day} onChange={e=>setDay(e.target.value as DayOfWeek)}>{days.map(d=><option key={d}>{d}</option>)}</select>
      <button className={control} onClick={()=>act(async()=>{
        const roles=new Map<string,number>();
        for(const id of look.itemIds){const item=items.find(i=>i.id===id);if(!item || item.laundryStatus==="in_wash") throw new Error("A piece is unavailable."); const role=normalizeCategoryToRole(item.category,item.subCategory);if(roles.has(role)) throw new Error("Two garments need the same role.");roles.set(role,id);}
        if(!roles.size || (roles.has("one_piece") && (roles.has("top")||roles.has("bottom")))) throw new Error("Choose a look with compatible pieces.");
        await setFullPlanOutfit(day,"campus",roles.get("top"),roles.get("bottom"),roles.get("footwear"),undefined,undefined,{onePieceId:roles.get("one_piece"),outerwearId:roles.get("outerwear"),accessoryId:roles.get("accessory"),occasion:look.occasion});
      },"Look added to planner.")}>Use on {day}</button>
      <button className={control} onClick={()=>{if(confirm("Delete this saved look? Your garments will be kept.")) void act(()=>db.outfits.delete(look.id!),"Look deleted.");}}>Delete look</button></details>)}</section>}
    <p role="status">{message}</p>
  </section>;
}
