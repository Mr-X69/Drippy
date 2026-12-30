import { visionColors as ALLOWED_COLORS } from "@/lib/garment-vision";

export function SecondaryColor({value, onChange}: {value?: string; onChange: (value: string) => void}) {
  return <label className="block text-xs font-medium">
    Secondary color
    <select className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-2 py-2"
      value={value ?? ""} onChange={event => onChange(event.target.value)}>
      <option value="">None</option>
      {value && !ALLOWED_COLORS.includes(value) && <option value={value}>{value}</option>}
      {ALLOWED_COLORS.map(name => <option key={name}>{name}</option>)}
    </select>
  </label>;
}
