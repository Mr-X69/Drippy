"use client";

import { memo, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { saveLook, type WardrobeItem } from "@/lib/db";
import { forecastOnDate, getPlannerForecast, localCalendarDate, subscribeWeatherLocation, type DailyForecast } from "@/lib/weather";
import { generateDeterministicOutfit, type CuratedOutfit, type RecommendationMode } from "@/lib/outfit-engine";
import { dailyStorageKey, readDailySelection, restoreDailySelection, type DailySelection } from "@/lib/daily-look";
import { isWearable, savedLookDraft } from "@/lib/saved-looks";
import { GarmentPhoto, LookDetails, lookControl, lookReasoning } from "./LookDetails";
import { ActivityControls } from "./ActivityControls";
import type { Activity } from "@/lib/outfit-engine";

const modeKey = "drippy_home_mode";
const same = (a: number[], b: number[]) => a.length === b.length && a.every(id => b.includes(id));
const outfitIds = (fit: CuratedOutfit | undefined) => fit?.pieces.map(piece => piece.item.id!) ?? [];
const coreIds = (fit: CuratedOutfit | undefined) => fit?.pieces
  .filter(piece => piece.role !== "accessory" && piece.role !== "outerwear").map(piece => piece.item.id!) ?? [];

function loadSelection(key: string) {
  try {return readDailySelection(window.localStorage,key);}
  catch {return undefined;}
}

function DailyLooks({date,mode,items,weather,activity}: {
  activity: Activity;
  date:string; mode:RecommendationMode; items:WardrobeItem[]; weather:DailyForecast | null | undefined;
}) {
  const key = dailyStorageKey(date,mode);
  // Keep temporary activity choices separate from the normal dated outfit.
  const custom = (activity.footwear ?? "any") !== "any" || (activity.exposure ?? "auto") !== "auto";
  const [daily,setDaily] = useState<DailySelection | undefined>(() => loadSelection(key));
  const [temporary,setTemporary] = useState<{activity:Activity; selection:DailySelection}>();
  const selection = custom ? temporary?.activity === activity ? temporary.selection : undefined : daily;
  const [randomHistory,setRandomHistory] = useState<number[][]>([]);
  const [random,setRandom] = useState<CuratedOutfit>();
  const [open,setOpen] = useState(false);
  const [message,setMessage] = useState("");
  const [storageError,setStorageError] = useState(false);
  const [skipWait,setSkipWait] = useState(false);
  const [saving,setSaving] = useState(false);
  const weatherSummary = weather ? `Forecast · ${weather.condition} · ${Math.round(weather.minTemperature)}°–${Math.round(weather.maxTemperature)}°C` : undefined;
  const selectedLocks = (custom ? temporary?.selection.locked : undefined) ?? daily?.locked;
  const locks = useMemo(() => (selectedLocks ?? []).filter(id => items.some(item => item.id === id && isWearable(item))),
    [items,selectedLocks]);
  const result = useMemo(() => {
    if (selection) {
      const restored = restoreDailySelection(items,mode,weather ?? null,selection,activity);
      if (restored) return {outfit:restored,error:undefined};
    }
    if (weather === undefined && items.length && !skipWait) return undefined;
    return generateDeterministicOutfit({inventory:items,mode,weather,activity,requiredItemIds:locks});
  },[items,mode,selection,weather,locks,skipWait,activity]);
  const fit = result?.outfit;
  useEffect(() => {
    if (!fit) return;
    const ids = outfitIds(fit);
    if (selection && same(selection.ids,ids) && same(selection.locked,locks)) return;
    const snapshot = {ids,locked:locks};
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (custom) {setTemporary({activity,selection:snapshot});return;}
      setDaily(snapshot);
      try {
        window.localStorage.setItem(key,JSON.stringify(snapshot));
      } catch {setStorageError(true);}
    });
    return () => {active=false;};
  },[fit,key,locks,selection,activity,custom]);
  function select(value: DailySelection) {
    if (custom) {setTemporary({activity,selection:value});return;}
    setDaily(value);
    try {window.localStorage.setItem(key,JSON.stringify(value));setStorageError(false);}
    catch {setStorageError(true);}
  }
  function refresh() {
    const prior = outfitIds(fit);
    const next = generateDeterministicOutfit({inventory:items,mode,weather,activity,requiredItemIds:locks,replaceOutfit:prior});
    if (!next.outfit) {setMessage(next.error ?? "No alternate combination was found.");return;}
    const ids = outfitIds(next.outfit);
    select({ids,locked:locks});
    setMessage(same(ids,prior) ? "No different compatible outfit was found with these locks." : "Today’s outfit updated.");
  }
  const currentRandom = useMemo(() => random && restoreDailySelection(items,mode,weather ?? null,{
    ids:outfitIds(random),locked:[],
  },activity),[random,items,mode,weather,activity]);
  function match() {
    const exclusions = [coreIds(fit),...randomHistory].filter(ids => ids.length);
    const result = generateDeterministicOutfit({inventory:items,mode,weather,activity,previousOutfits:exclusions,
      avoidRepeatCore:true,sample:Math.random()});
    if (!result.outfit) {setMessage(result.error ?? "No compatible match was found.");return;}
    const core = coreIds(result.outfit);
    if (exclusions.some(ids => same(ids,core))) {
      setMessage("No unused compatible match was found. The match history has been refreshed.");
      setRandomHistory(currentRandom ? [coreIds(currentRandom)] : []);
      return;
    }
    setRandom(result.outfit);
    setRandomHistory([...randomHistory.slice(-9),core]);
    setMessage("");
  }
  async function save(outfit: CuratedOutfit) {
    setSaving(true);
    try {
      await saveLook(savedLookDraft(outfit,mode,weatherSummary));
      setMessage("Look saved.");
    } catch (error) {setMessage(error instanceof Error ? error.message : "Could not save the look.");}
    finally {setSaving(false);}
  }

  return <>
    <section aria-label="Today’s outfit" className="space-y-3 rounded-3xl bg-[#eee8db] p-4">
      {weatherSummary && <p className="text-xs text-[#514b3e]">{weatherSummary}</p>}
      {!result ? <div className="space-y-2"><p>Checking today’s forecast…</p>
        <button className={lookControl} onClick={() => setSkipWait(true)}>Find outfit now</button></div> : fit ? <>
        {!open && <ul className="grid grid-cols-3 gap-2">
          {fit.pieces.slice(0,3).map(({item}) => <li key={item.id} className="min-w-0">
            <GarmentPhoto item={item} /><p className="mt-1 truncate text-xs">{item.name}</p>
          </li>)}
        </ul>}
        {open ? <LookDetails items={fit.pieces.map(piece => piece.item)} mode={mode} occasion={fit.occasion}
          explanation={fit.reasoning} partial={fit.missingExplanation}>
          {item => <label className="flex gap-1 text-xs"><input type="checkbox" checked={locks.includes(item.id!)}
            onChange={event => select({ids:outfitIds(fit),locked:event.target.checked ? [...locks,item.id!] : locks.filter(id => id !== item.id)})} />
            Lock {item.name}</label>}
        </LookDetails> : <>
          {fit.isPartial && <p className="text-sm font-semibold">Partial outfit · {fit.missingExplanation}</p>}
          <p className="text-sm text-[#4f493d]">{lookReasoning(fit.reasoning, fit.missingExplanation)}</p>
        </>}
        <div className="flex flex-wrap gap-2">
          <button className={lookControl} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide outfit details" : "Open outfit"}</button>
          <button className="rounded-xl bg-[#dce9b6] px-3 py-2 text-sm font-medium text-[#27341f]" onClick={refresh}>Refresh outfit</button>
          <button className={lookControl} disabled={saving} onClick={() => void save(fit)}>Save look</button>
        </div>
      </> : <p className="text-sm">{items.length ? result.error : "Add garments to get your first outfit."}</p>}
    </section>
    <section aria-label="Random Match" className="space-y-3 rounded-3xl border border-[#ded9cf] bg-[#f7f3eb] p-4">
      <h2 className="font-serif text-2xl">Random Match</h2>
      {currentRandom && <LookDetails items={currentRandom.pieces.map(piece => piece.item)} mode={mode}
        occasion={currentRandom.occasion} explanation={currentRandom.reasoning} partial={currentRandom.missingExplanation} />}
      {!currentRandom && <p className="text-sm">{random ? "Some garments are no longer available." : "Explore another combination from your wardrobe."}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="rounded-full bg-[#2D3A2F] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60" disabled={!fit} onClick={match}>{random ? "Regenerate match" : "Find a match"}</button>
        {currentRandom && <button className={lookControl} disabled={saving} onClick={() => void save(currentRandom)}>Save match</button>}
      </div>
    </section>
    <p role="status" className="text-sm empty:hidden">{storageError ? "This device could not remember the daily look. " : ""}{message}</p>
  </>;
}

function HomeOutfits({items}: {items?:WardrobeItem[]}) {
  const [clock,setClock] = useState<Date>();
  const [weather,setWeather] = useState<DailyForecast | null>();
  const [mode,setMode] = useState<RecommendationMode>("everyday");
  const [activity,setActivity] = useState<Activity>({});
  useEffect(() => {
    let active = true;
    let request = 0;
    const sync = () => {
      const current = ++request;
      void getPlannerForecast().then(result => {
        if (!active || current !== request) return;
        const now = new Date();
        const date = localCalendarDate(now,result.status === "ready" ? result.window.timezone : undefined);
        setWeather(forecastOnDate(result,date,date) ?? null);
      });
    };
    queueMicrotask(() => {
      if (!active) return;
      setClock(new Date());
      try {if (window.localStorage.getItem(modeKey) === "creative") setMode("creative");}
      catch { /* Use the default mode if local preferences are inaccessible. */ }
      sync();
    });
    const unsubscribe = subscribeWeatherLocation(() => {setWeather(undefined);sync();});
    function refresh() {setClock(new Date());sync();}
    window.addEventListener("focus",refresh);
    const timer = window.setInterval(refresh,60_000 * 15);
    return () => {active=false;unsubscribe();window.removeEventListener("focus",refresh);window.clearInterval(timer);};
  },[]);
  const date = clock && localCalendarDate(clock);
  return <section className="space-y-3 px-5 py-4">
    <nav aria-label="Wardrobe shortcuts" className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
      <a href="#my-wardrobe" className="underline underline-offset-4">My Wardrobe</a>
      <Link href="/style?library=1" className="underline underline-offset-4">Saved looks</Link>
      <Link href="/planner" className="underline underline-offset-4">Weekly Planner</Link>
    </nav>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-serif text-3xl">Today’s Outfit</h2>
      <select aria-label="Recommendation mode" className={lookControl} value={mode} onChange={event => {
        const value = event.target.value as RecommendationMode;
        setMode(value);
        try {window.localStorage.setItem(modeKey,value);} catch { /* The selection still applies for this session. */ }
      }}>
        <option value="everyday">Everyday</option><option value="creative">Creative</option>
      </select>
    </div>
    {date && <time className="block text-xs text-[#655f52]" dateTime={date}>{date}</time>}
    <ActivityControls value={activity} onChange={setActivity}/>
    {date && items ? <DailyLooks key={date + mode} date={date} mode={mode} items={items} weather={weather} activity={activity} /> :
      <p className="text-sm">Loading wardrobe…</p>}
  </section>;
}

export default memo(HomeOutfits);
