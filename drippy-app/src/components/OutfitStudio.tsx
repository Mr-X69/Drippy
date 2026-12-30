"use client";

import { readWardrobeMetadata } from "@/lib/wardrobe-index";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db, saveLook, type Outfit, type WardrobeItem } from "@/lib/db";
import { generateDeterministicOutfit, type OutfitOccasion, type RecommendationMode } from "@/lib/outfit-engine";
import { isWearable, lookMode, savedLookDraft } from "@/lib/saved-looks";
import { getLiveWeather, type WeatherData } from "@/lib/weather";
import { LookDetails, lookControl } from "./LookDetails";
import { SavedLooks } from "./SavedLooks";
import TryOn from "./TryOn";
import { ActivityControls } from "./ActivityControls";
import type { Activity } from "@/lib/outfit-engine";

const occasions: OutfitOccasion[] = ["casual","college","smart_casual","work","formal","dinner","gym","outing"];

function Studio({items, look, initialAnchorId}: {items:WardrobeItem[]; look?:Outfit; initialAnchorId:number}) {
  const [anchor,setAnchor] = useState(initialAnchorId);
  const [activity,setActivity] = useState<Activity>({});
  const [mode,setMode] = useState<RecommendationMode>(look ? lookMode(look) ?? "everyday" : "everyday");
  const [occasion,setOccasion] = useState<OutfitOccasion>(occasions.find(value => value === look?.occasion) ?? "casual");
  const [locks,setLocks] = useState<number[]>(look?.itemIds ?? []);
  const [editing,setEditing] = useState(!look);
  const [history,setHistory] = useState<number[][]>([]);
  const [weather,setWeather] = useState<WeatherData | null>(null);
  const [message,setMessage] = useState("");
  const [saving,setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    void getLiveWeather().then(value => {if (active) setWeather(value);}).catch(() => {});
    return () => {active = false;};
  },[]);
  const result = useMemo(() => editing ? generateDeterministicOutfit({inventory:items,occasion,mode,weather,activity,
    requiredItemIds:[...new Set([...locks,...(anchor ? [anchor] : [])])],previousOutfits:history}) : undefined,
    [items,occasion,mode,weather,activity,anchor,locks,history,editing]);
  const fit = result?.outfit;
  const ids = fit?.pieces.map(piece => piece.item.id!) ?? [];
  const originals = look?.itemIds.map(id => items.find(item => item.id === id)).filter(item => item !== undefined) ?? [];
  const missing = (look?.removedItemCount ?? 0) + (look?.itemIds.length ?? 0) - originals.length;

  async function persist() {
    if (!fit) return;
    setSaving(true);
    try {
      await saveLook(savedLookDraft(fit,mode,weather ? "Current conditions · " + weather.summary : undefined),look?.id);
      setMessage(look ? "Look updated." : "Look saved.");
    } catch (error) {setMessage(error instanceof Error ? error.message : "Could not save the look.");}
    finally {setSaving(false);}
  }

  return <section className="space-y-4 rounded-3xl bg-[#f5f2eb] p-4">
    <h1 className="font-serif text-3xl">Style Lab</h1>
    {look && !editing ? <>
      <h2 className="break-words font-medium">{look.name}</h2>
      <LookDetails items={originals} mode={lookMode(look)} occasion={look.occasion}
        missing={missing} explanation={look.description} weather={look.weatherSummary} />
      <button className={lookControl} onClick={() => {
        setLocks(originals.filter(isWearable).map(item => item.id!));
        setEditing(true);
      }}>Modify this look</button>
    </> : <>
      <div className="flex flex-wrap gap-2">
        <select className={lookControl} aria-label="Recommendation mode" value={mode} onChange={e=>setMode(e.target.value as RecommendationMode)}>
          <option value="everyday">Everyday</option><option value="creative">Creative</option>
        </select>
        <select className={lookControl} aria-label="Occasion" value={occasion} onChange={e=>setOccasion(e.target.value as OutfitOccasion)}>
          {occasions.map(value => <option key={value} value={value}>{value === "smart_casual" ? "Smart casual" : value}</option>)}
        </select>
        <select className={lookControl + " max-w-full"} aria-label="Anchor garment" value={anchor}
          onChange={e=>{setAnchor(Number(e.target.value));setLocks([]);}}>
          <option value={0}>Any anchor garment</option>
          {items.filter(isWearable).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      <ActivityControls value={activity} onChange={next=>{setActivity(next);setHistory([]);setMessage("");}}/>
      {fit ? <>
        <LookDetails items={fit.pieces.map(piece => piece.item)} mode={mode} occasion={occasion} explanation={fit.reasoning}
          partial={fit.missingExplanation} weather={weather ? "Current conditions · " + weather.summary : undefined}>
          {item => <label className="flex gap-1"><input type="checkbox" checked={locks.includes(item.id!)}
            onChange={event => setLocks(event.target.checked ? [...locks,item.id!] : locks.filter(id => id !== item.id))} />Lock</label>}
        </LookDetails>
        <div className="flex flex-wrap gap-2">
          <button className={lookControl} onClick={()=>{setHistory([...history.slice(-15),ids]);setMessage("");}}>Try another combination</button>
          <button className={lookControl} disabled={saving} onClick={() => void persist()}>{look ? "Update saved look" : "Save look"}</button>
        </div>
        {history.some(prior => prior.length === ids.length && prior.every(id => ids.includes(id))) &&
          <p className="text-sm">No unused compatible combination was found with the current settings.</p>}
      </> : <p>{result?.error}</p>}
      {locks.length > 0 && <button className={lookControl} onClick={()=>setLocks([])}>Unlock all pieces</button>}
    </>}
    <TryOn ids={editing?ids:look?.itemIds??[]} missing={editing?0:missing}/>
    <p role="status">{message}</p>
  </section>;
}

export default function OutfitStudio({initialAnchorId = 0, lookId = 0}: {initialAnchorId?:number;lookId?:number}) {
  const items = useLiveQuery(readWardrobeMetadata);
  const looks = useLiveQuery(() => db.outfits.orderBy("createdAt").reverse().toArray());
  if (!items || (lookId && !looks)) return <h1 className="p-4 font-serif text-3xl">Loading Style Lab…</h1>;
  const look = looks?.find(entry => entry.id === lookId);
  return <div className="space-y-4">
    {lookId && !look ? <p className="p-4">This saved look is no longer available. <Link href="/style?library=1" className="underline">Browse saved looks</Link></p> :
      <Studio key={(look?.id ?? 0) + ":" + initialAnchorId} items={items} initialAnchorId={initialAnchorId} look={look} />}
    <SavedLooks looks={looks} items={items} />
  </div>;
}
