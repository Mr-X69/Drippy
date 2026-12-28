"use client";

import { useState } from "react";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type DayOfWeek, type Outfit, type WardrobeItem } from "@/lib/db";
import { lookMode, reuseSavedLook } from "@/lib/saved-looks";
import { LookDetails, lookControl } from "./LookDetails";

const days: DayOfWeek[] = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

export function SavedLooks({looks, items}: {looks?: Outfit[]; items?: WardrobeItem[]}) {
  const [opened,setOpened] = useState<number>();
  const [day,setDay] = useState<DayOfWeek>("Mon");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const openedLook = looks?.find(look => look.id === opened);
  const ids = openedLook?.itemIds;
  const loaded = useLiveQuery(async () => {
    if (items || !ids) return;
    const garments = await db.wardrobe_items.bulkGet(ids);
    return {id:opened,garments:garments.filter(item => item !== undefined)};
  },[items,opened,ids]);
  const source = items ?? (loaded?.id === opened ? loaded?.garments : undefined);
  const garments = openedLook?.itemIds.flatMap(id => {
    const garment = source?.find(item => item.id === id);
    return garment ? [garment] : [];
  }) ?? [];
  async function act(work: () => Promise<string>) {
    setBusy(true);
    try {setMessage(await work());}
    catch (error) {setMessage(error instanceof Error ? error.message : "The look could not be updated.");}
    finally {setBusy(false);}
  }
  return <section id="saved-looks" className="scroll-mt-6 space-y-3 rounded-3xl bg-[#f0ebe1] p-4">
    <h2 className="font-serif text-2xl">Saved looks</h2>
    {!looks ? <p>Loading saved looks…</p> : !looks.length && <p>Save an outfit from Home or Style Lab to start your collection.</p>}
    {looks?.map(look => {
      const id = look.id!;
      const missing = (look.removedItemCount ?? 0) + look.itemIds.length - garments.length;
      return <article key={id} className="space-y-3 rounded-2xl bg-[#faf7f0] p-3">
        <button type="button" className="w-full break-words text-left font-medium" aria-expanded={opened === id}
          onClick={() => {setOpened(opened === id ? undefined : id); setMessage("");}}>
          {look.name}
          <span className="mt-1 block text-xs font-normal capitalize">{lookMode(look) ?? "Mode unrecorded"} · {look.itemIds.length} garments</span>
        </button>
        {opened === id && (!items && loaded?.id !== id ? <p>Loading garments…</p> : <>
          <LookDetails items={garments} missing={missing} mode={lookMode(look)} occasion={look.occasion}
            explanation={look.description} weather={look.weatherSummary} />
          <div className="flex flex-wrap items-center gap-2">
            <Link href={"/style?look=" + id} className={lookControl}>Edit in Style Lab</Link>
            <button type="button" disabled={busy} className={lookControl} onClick={() => {
              if (confirm("Delete this saved look? Your garments will be kept.")) {
                void act(async () => {await db.outfits.delete(id); return "Look deleted.";});
              }
            }}>Delete look</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select className={lookControl} aria-label="Planner day" value={day} onChange={e => setDay(e.target.value as DayOfWeek)}>
              {days.map(value => <option key={value}>{value}</option>)}
            </select>
            <button type="button" className={lookControl} disabled={busy} onClick={() => void act(async () => {
              if (await reuseSavedLook(id,day) === "occupied") {
                if (!confirm("Replace the existing Planner outfit for " + day + "?")) return "Planner outfit kept.";
                await reuseSavedLook(id,day,true);
              }
              return "Look added to planner.";
            })}>Use on {day}</button>
          </div>
        </>)}
      </article>;
    })}
    <p role="status" className="text-sm">{message}</p>
  </section>;
}
