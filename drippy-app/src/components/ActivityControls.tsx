import type { Activity } from "@/lib/outfit-engine";

export function ActivityControls({value,onChange,day,disabled}: {
  value: Activity; onChange: (activity:Activity)=>void; day?:string; disabled?:boolean;
}) {
  const control="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs";
  return <fieldset disabled={disabled} className="my-2 flex min-w-0 flex-wrap gap-2 text-xs text-stone-700">
    <legend className="mb-1">Activity preferences{day ? " · "+day : ""} · this session</legend>
    <label className="grid gap-1">Footwear requirement
      <select className={control} value={value.footwear ?? "any"}
        onChange={e=>onChange({...value,footwear:e.target.value as Activity["footwear"]})}>
        <option value="any">No extra restriction</option>
        <option value="closed">Closed shoes</option>
        <option value="walking">Closed walking shoes</option>
        <option value="athletic">Athletic shoes</option>
        <option value="waterproof">Waterproof shoes</option>
      </select>
    </label>
    <label className="grid gap-1">Activity setting
      <select className={control} value={value.exposure ?? "auto"}
        onChange={e=>onChange({...value,exposure:e.target.value as Activity["exposure"]})}>
        <option value="auto">Use forecast</option>
        <option value="indoor">Indoors</option>
        <option value="outdoor">Outdoors</option>
      </select>
    </label>
  </fieldset>;
}
