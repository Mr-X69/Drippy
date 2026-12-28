"use client";
import {useState} from "react";
import {exportBackup,parseBackup,restoreBackup} from "@/lib/backup";
import {clearConfiguredLocation,setConfiguredLocation} from "@/lib/weather";
export default function BackupControls(){
  const [backup,setBackup]=useState<ReturnType<typeof parseBackup>|null>(null);
  const [status,setStatus]=useState("");
  return <section className="rounded-2xl bg-white p-4 space-y-3"><h2 className="font-serif text-xl">Wardrobe backup</h2>
    <button className="underline" onClick={async()=>{try{const data=await exportBackup(); const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"})); const a=document.createElement("a");a.href=url;a.download="drippy-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{setStatus("Could not export your wardrobe.");}}}>Download backup</button>
    <label className="block">Preview a backup<input className="block max-w-full" type="file" accept=".json" onChange={async e=>{const file=e.target.files?.[0];setBackup(null);setStatus("");if(!file)return;try{setBackup(parseBackup(JSON.parse(await file.text())));}catch(err){setStatus(err instanceof Error?err.message:"Invalid backup.");}}}/></label>
    {backup && <div><p>{backup.wardrobe.length} garments · {backup.outfits.length} looks · {backup.slots.length} slots</p><button className="underline" onClick={async()=>{if(!confirm("Replace all garments, saved looks, planner slots and location settings with this backup?"))return;try{const location=await restoreBackup(backup);if(location)setConfiguredLocation(location);else clearConfiguredLocation();window.location.reload();}catch{setStatus("Restore failed. Please check the backup.");}}}>Replace wardrobe with this backup</button></div>}
    <p role="status">{status}</p></section>;
}
