import { DETAILS, type Evidence, readEvidence } from "./evidence";
import { describeColor, metallicFinish, ALLOWED_COLORS } from "./colors";

export const VISION_CATEGORIES = ["Top", "Bottom", "One-piece", "Outerwear", "Footwear", "Accessory"];
export const OCCASIONS = ["College Casual", "Presentation / Formal", "Fest / Traditional", "Lab Day","Work","Smart casual","Dinner","Gym","Outing","Casual"];
export const DETAIL_FIELDS = DETAILS;
export const visionColors = [...ALLOWED_COLORS,"Indigo","Ivory","Maroon","Tan","Gold","Silver","Teal","Grey","Purple","Orange","Burgundy","Camel","Unspecified"];
export const knownShade=(s:string)=>visionColors.includes(s)||!!describeColor(s)||!!metallicFinish(s);
export type GarmentDetails = Partial<Record<typeof DETAIL_FIELDS[number], string>>;
export interface VisionSuggestion extends GarmentDetails {
  name: string;
  category: string;
  color: string;
  occasions: string[];
  uncertain: boolean;
  evidence?:Evidence;
}

export function parseSuggestion(value: unknown): VisionSuggestion {
  if (!value || typeof value !== "object") throw new Error("Missing suggestion");
  const v = value as Record<string, unknown>;
  if (typeof v.name !== "string" || !v.name.trim() || v.name.length > 120 ||
      typeof v.category !== "string" || !VISION_CATEGORIES.includes(v.category) ||
      typeof v.color !== "string" || !knownShade(v.color) ||
      !Array.isArray(v.occasions) || !v.occasions.every(o => OCCASIONS.includes(o)) ||
      typeof v.uncertain !== "boolean") throw new Error("Invalid suggestion");
  const details: GarmentDetails = {};
  for (const key of DETAIL_FIELDS) {
    if(key==="material") continue;
    const field = v[key];
    if (field == null || field === "") continue;
    if(key==="secondaryColor" && (typeof field!=="string"||!knownShade(field))) throw Error("Invalid detail");
    if (typeof field !== "string" || field.length > 100 || /^(unknown|n\/a|unavailable|unspecified)$/i.test(field.trim())) continue;
    details[key] = field.trim();
  }
  const evidence=readEvidence(Array.isArray(v.evidence)?v.evidence:
    Object.entries(v.evidence??{}).map(([field,entry])=>({...entry as object,field})));
  for(const key of DETAIL_FIELDS) if(evidence[key]?.confidence==="unknown") delete details[key];
  if(v.evidence){
    for(const key of ["name","category","color","occasions",...Object.keys(details)]){
      evidence[key]??={confidence:"unknown",source:"unknown"};
    }
  }
  return { ...(v.evidence?{evidence}:{}),name: v.name.trim(), category: v.category, color: v.color,
    occasions: [...new Set<string>(v.occasions)], uncertain: v.uncertain || Object.values(evidence).some(x=>x.confidence==="low"||x.confidence==="unknown"), ...details };
}

// Bound callers even when an SDK ignores cancellation. The same signal also
// reaches the underlying request so a supported transport releases resources.
export async function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  let stop!: () => void;
  const abort = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  try { return await Promise.race([work, abort]); }
  finally { signal.removeEventListener("abort", stop); }
}

// Successful suggestions only. Store a digest, never the image itself.
// Scope the cache to this page and intake schema. Explicit analysis bypasses it.
const recent=new Map<string,{until:number;value:VisionSuggestion}>();
export async function requestSuggestion(image: string, signal: AbortSignal,reuse=false) {
  const digest=globalThis.crypto?.subtle ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(image)))).join("."):"";
  const cached=recent.get(digest);
  signal.throwIfAborted();
  if(reuse && cached && cached.until>Date.now())return structuredClone(cached.value);
  const response = await fetch("/api/autotag", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image }), signal: AbortSignal.any([signal, AbortSignal.timeout(32_000)]),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error || "Analysis failed. Retry or enter details manually.");
  const value=parseSuggestion(result);
  if(digest){
    if(recent.size>=16)recent.delete(recent.keys().next().value!);
    recent.set(digest,{until:Date.now()+120000,value:structuredClone(value)});
  }
  return value;
}

// The same queue serves all batches and retries within one modal instance.
export class VisionQueue {
  private waiting = new Map<string, (signal: AbortSignal) => Promise<void>>();
  private active = new Map<string, AbortController>();

  enqueue(id: string, job: (signal: AbortSignal) => Promise<void>) {
    if (this.active.has(id)) return;
    this.waiting.set(id, job);
    this.drain();
  }
  cancel(id: string) {
    this.waiting.delete(id);
    this.active.get(id)?.abort();
  }
  clear() {
    this.waiting.clear();
    for (const controller of this.active.values()) controller.abort();
  }
  private drain() {
    while (this.active.size < 2 && this.waiting.size) {
      const [id, job] = this.waiting.entries().next().value!;
      this.waiting.delete(id);
      const controller = new AbortController();
      this.active.set(id, controller);
      void job(controller.signal).finally(() => {
        this.active.delete(id);
        this.drain();
      });
    }
  }
}
