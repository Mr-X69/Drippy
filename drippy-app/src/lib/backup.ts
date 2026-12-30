import {normalizeCategoryToRole} from "./outfit-engine";
import {db, visitWardrobe, planGarmentRoles, type WardrobeItem, type Outfit, type PlanSlot} from "./db";
import {getConfiguredLocation, type ConfiguredLocation} from "./weather";

import { DETAILS } from "./evidence";
import type {Preview} from "./db";
interface Backup { originals?:{id:number;image:string}[]; previews?:Preview[];version:1; wardrobe:WardrobeItem[]; outfits:Outfit[]; slots:PlanSlot[]; location:ConfiguredLocation|null}
export async function exportBackup(privateImages=false): Promise<Backup> {
  return db.transaction("r",db.tables,async()=>({
    version:1 as const, originals:await db.originals.toArray(), ...(privateImages?{previews:await db.previews.toArray()}:{}), wardrobe:await db.wardrobe_items.toArray(), outfits:await db.outfits.toArray(),
    slots:await db.planned_slots.toArray(), location:getConfiguredLocation(),
  }));
}
// Keep the v1 JSON shape and one consistent database snapshot without
// holding every original plus one inventory-sized JSON string in JS.
export function exportBackupBlob(privateImages=false): Promise<Blob> {
  return db.transaction("r", db.tables, async () => {
    const parts: BlobPart[] = ['{"version":1,"wardrobe":['];
    let pending: string[] = [];
    let first = true;
    await visitWardrobe(row => {
      if (!first) pending.push(",");
      first = false;
      pending.push(JSON.stringify(row));
      if (pending.length >= 63) {
        parts.push(new Blob(pending));
        pending = [];
      }
    });
    parts.push(...pending, '],"originals":[');
    let comma="";
    await db.originals.each(row=>{parts.push(new Blob([comma,JSON.stringify(row)]));comma=",";});
    if(privateImages){
      parts.push('],"previews":[');comma="";
      await db.previews.each(row=>{parts.push(new Blob([comma,JSON.stringify(row)]));comma=",";});
    }
    parts.push('],"outfits":', JSON.stringify(await db.outfits.toArray()),
      ',"slots":', JSON.stringify(await db.planned_slots.toArray()),
      ',"location":', JSON.stringify(getConfiguredLocation()), "}");
    return new Blob(parts, { type: "application/json" });
  });
}

function record(value: unknown): value is Record<string,unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const strings = (v:unknown) => Array.isArray(v) && v.every(s=>typeof s==="string");
const positiveId = (v:unknown):v is number => typeof v==="number" && Number.isSafeInteger(v) && v>0;
function optionalFields(
  label: string, row: Record<string, unknown>, fields: string[],
  valid: (value: unknown) => boolean, expected: string,
) {
  for (const field of fields) {
    if (row[field] !== undefined && !valid(row[field])) {
      throw new Error(label + " — " + field + " must be " + expected + ".");
    }
  }
}
const text = (value: unknown) => typeof value === "string";
const flag = (value: unknown) => typeof value === "boolean";
const timestamp = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function parseBackup(value:unknown): Backup {
  if(!record(value)||value.version!==1) throw new Error("Unsupported backup version.");
  const garments = new Map<number, Record<string, unknown>>();
  const slots = new Set<string>();
  for(const key of ["wardrobe","outfits","slots"] as const){
    const rows=value[key];
    if(!Array.isArray(rows)) throw new Error("Missing backup table: "+key);
    const keys=new Set<number>();
    for(const row of rows){
      if(!record(row)||!positiveId(row.id)||keys.has(row.id)) throw new Error("Invalid or duplicate ID in "+key);
      keys.add(row.id);
      const label = (key === "wardrobe" ? "Garment" : key === "outfits" ? "Saved look" : "Planner slot") + " #" + row.id;
      optionalFields(label, row, ["occasion"], text, "text");
      if(key==="wardrobe"){
        for (const field of ["name", "imageUrl", "category", "color"]) {
          if (!text(row[field])) throw new Error(label + " — " + field + " must be text.");
        }
        if (!String(row.category).trim()) throw new Error(label + " needs a category.");
        if (!strings(row.tags) || !strings(row.season)) throw new Error(label + " needs text lists for tags and season.");
        if (!flag(row.favorite) || !timestamp(row.createdAt)) throw new Error(label + " has an invalid favorite flag or creation time.");
        if(row.evidence!==undefined&&(!record(row.evidence)||Object.values(row.evidence).some(e=>!record(e)||
          !["high","medium","low","unknown"].includes(String(e.confidence))||typeof e.confidence!=="string"||
          !["inferred","observed","user","unknown"].includes(String(e.source))||typeof e.source!=="string"))) throw Error("Invalid evidence.");
        optionalFields(label, row, [...DETAILS, "brand"], text, "text");
        optionalFields(label, row, ["occasions"], strings, "a list of text labels");
        optionalFields(label, row, ["isSample", "inLaundry"], flag, "true or false");
        optionalFields(label, row, ["updatedAt"], timestamp, "a valid timestamp");
        if (row.laundryStatus !== undefined && row.laundryStatus !== "clean" && row.laundryStatus !== "in_wash") {
          throw new Error(label + " has an invalid laundry status.");
        }
        garments.set(row.id, row);
      } else {
        if(!Array.isArray(row.itemIds)||row.itemIds.some(id=>!garments.has(id))||new Set(row.itemIds).size!==row.itemIds.length)throw new Error("Broken garment reference in backup.");
        if(key==="outfits" && (typeof row.name!=="string"||!strings(row.tags)||!strings(row.season)||typeof row.favorite!=="boolean"||!timestamp(row.createdAt)))throw new Error("Invalid saved look.");
        if (key === "outfits") optionalFields(label, row, ["lastWorn"], timestamp, "a valid timestamp");
        if(key==="outfits" && (
          (row.description !== undefined && typeof row.description !== "string") ||
          (row.weatherSummary !== undefined && typeof row.weatherSummary !== "string") ||
          (row.removedItemCount !== undefined && (!Number.isSafeInteger(row.removedItemCount) || Number(row.removedItemCount) < 0))
        )) throw new Error("Invalid saved look details.");
        if(key==="slots"){
          if (typeof row.day !== "string" || !["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].includes(row.day) ||
              typeof row.track !== "string" || !row.track.trim() || !timestamp(row.updatedAt)) {
            throw new Error(label + " has an invalid day, track or update time.");
          }
          optionalFields(label, row, ["isRestDay", "isLocked"], flag, "true or false");
          optionalFields(label, row, ["reasoning"], text, "text");
          optionalFields(label, row, ["harmonyScore"], Number.isFinite, "a finite number");
          const slotKey=JSON.stringify([row.day,row.track]);if(slots.has(slotKey))throw new Error("Duplicate planner slot.");slots.add(slotKey);
          const roles = Object.entries(planGarmentRoles).filter(([key]) => row[key] !== undefined);
          const roleIds = roles.map(([key]) => row[key]);
          for (const [key, role] of roles) {
            const id = row[key];
            const garment = positiveId(id) ? garments.get(id) : undefined;
            if (!garment || normalizeCategoryToRole(String(garment.category), garment.subCategory as string | undefined) !== role) {
              throw new Error("Garment category does not match its planner role.");
            }
          }
          if(roleIds.length!==row.itemIds.length||new Set(roleIds).size!==roleIds.length||roleIds.some(id=>!(row.itemIds as unknown[]).includes(id))||(row.onePieceId && (row.topId || row.bottomId)))throw new Error("Inconsistent planner roles.");
        }
      }
    }
  }
  for(const key of ["originals","previews"] as const){
    if(value[key]===undefined) continue;
    const rows=value[key], seen=new Set<number>();
    if(!Array.isArray(rows)) throw Error("Invalid photo archive.");
    for(const row of rows){
      if(!record(row)||!positiveId(row.id)||seen.has(row.id)||typeof row.image!=="string"||
        row.image.length>14_000_000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(row.image) ||
        (key==="originals"?!garments.has(row.id):!strings(row.names)||!timestamp(row.createdAt)||!flag(row.verified)))
        throw Error("Invalid or duplicate photo in backup.");
      seen.add(row.id);
    }
  }
  const loc=value.location;
  if(loc!==null && (!record(loc)||typeof loc.name!=="string"||(loc.type !== "manual" && loc.type !== "geolocation")||typeof loc.latitude!=="number"||!Number.isFinite(loc.latitude)||Math.abs(loc.latitude)>90||typeof loc.longitude!=="number"||!Number.isFinite(loc.longitude)||Math.abs(loc.longitude)>180))throw new Error("Invalid location in backup.");
  if (record(loc)) optionalFields("Location", loc, ["country", "admin1"], text, "text");
  return value as unknown as Backup;
}
export async function restoreBackup(value:unknown){
  const backup=parseBackup(value);
  await db.transaction("rw",db.tables,async()=>{
    for(const table of db.tables) if(table.name!=="previews") await table.clear();
    if(backup.previews){
      await db.previews.clear();
      await db.previews.bulkAdd(backup.previews);
    }
    if(backup.originals) await db.originals.bulkAdd(backup.originals);
    await db.wardrobe_items.bulkAdd(backup.wardrobe);
    await db.outfits.bulkAdd(backup.outfits);
    await db.planned_slots.bulkAdd(backup.slots);
  });
  return backup.location;
}
