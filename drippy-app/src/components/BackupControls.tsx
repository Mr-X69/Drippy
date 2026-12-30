"use client";
import {useState} from "react";
import {exportBackupBlob,parseBackup,restoreBackup} from "@/lib/backup";
import {clearConfiguredLocation,setConfiguredLocation} from "@/lib/weather";
export default function BackupControls(){
  const [include,setInclude]=useState(false);
  const [backup,setBackup]=useState<ReturnType<typeof parseBackup>|null>(null);
  const [status,setStatus]=useState("");
  const [progress, setProgress] = useState("");
  const busy = Boolean(progress);
  async function download() {
    setStatus("");
    setProgress("Preparing backup…");
    try {
      const url = URL.createObjectURL(await exportBackupBlob(include));
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = "drippy-backup.json";
        link.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setStatus("Could not export your wardrobe.");
    } finally {
      setProgress("");
    }
  }
  async function preview(file?: File) {
    setBackup(null);
    setStatus("");
    if (!file) return;
    setProgress("Checking backup…");
    try {
      setBackup(parseBackup(JSON.parse(await file.text())));
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Invalid backup.");
    } finally {
      setProgress("");
    }
  }
  async function restore() {
    if (!backup || !confirm((backup.previews?"Replace private try-on history too? ":"")+"Replace all garments, saved looks, planner slots and location settings with this backup?")) return;
    setProgress("Restoring wardrobe…");
    try {
      const location = await restoreBackup(backup);
      if (location) setConfiguredLocation(location);
      else clearConfiguredLocation();
      window.location.reload();
    } catch {
      setStatus("Restore failed. Please check the backup.");
      setProgress("");
    }
  }
  return <section className="rounded-2xl bg-white p-4 space-y-3"><h2 className="font-serif text-xl">Wardrobe backup</h2>
    <label className="block text-sm"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include private try-on history in this unencrypted file</label>
    {backup?.previews && <p>Also replaces private try-on history ({backup.previews.length} images).</p>}
    <button className="rounded-full bg-[#2D3A2F] px-4 py-2.5 text-sm font-medium text-white" disabled={busy} onClick={download}>Download backup</button>
    <label className="block">Preview a backup<input className="mt-2 block min-h-11 w-full max-w-full text-xs file:mr-2 file:rounded-full file:bg-[#edf1da] file:px-3 file:py-2.5" type="file" accept=".json" disabled={busy} onChange={e => void preview(e.target.files?.[0])} /></label>
    {backup && <div><p>{backup.wardrobe.length} garments · {backup.outfits.length} looks · {backup.slots.length} slots</p><button className="mt-3 rounded-xl border border-[#944b35] px-3 py-2.5 text-sm text-[#833a29]" disabled={busy} onClick={restore}>Replace wardrobe with this backup</button></div>}
    <p role="status">{progress || status}</p></section>;
}
