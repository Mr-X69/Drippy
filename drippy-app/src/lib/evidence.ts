export const EXTRA = ["baseColor","accentColors","shade","distribution","finish","patternScale","density","contrast","dominance","secondaryPattern","printPlacement","texture","inferredMaterial","collar","neckline","sleeves","length","waist","fit","silhouette","closure","pockets","layering","function","weather","seasons","keywords"] as const;
export const DETAILS = ["subCategory","secondaryColor","pattern","style","formality", ...EXTRA,"material"] as const;
export type Detail = typeof DETAILS[number];
export type Attributes = Partial<Record<Detail,string>>;
export const predicted = ["name","category","color","occasions",...DETAILS.filter(k=>k!=="material")] as const;
export type Source = "observed"|"inferred"|"unknown"|"user";
export type Confidence = "high"|"medium"|"low"|"unknown";
export type Evidence = Record<string,{confidence:Confidence;source:Source}>;
export const userValue = {confidence:"unknown",source:"user"} as const;
export function readEvidence(raw:unknown):Evidence {
  const result:Evidence={};
  if(!Array.isArray(raw)) return result;
  for(const row of raw) {
    if(!row || !predicted.includes(row.field)) continue;
    const confidence=["high","medium","low"].includes(row.confidence)?row.confidence:"unknown";
    const source=confidence==="unknown"?"unknown":row.field==="inferredMaterial"?"inferred":
      ["inferred","observed"].includes(row.source)?row.source:"unknown";
    result[row.field]={confidence,source};
  }
  return result;
}
export const list=(s?:string)=>s?.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean)??[];
export function fieldsOf(row:Attributes):Attributes {
  return Object.fromEntries(DETAILS.map(k=>[k,row[k]]));
}
export function reviewed(evidence:Evidence,keys?:Set<string>):Evidence{
  const out={...evidence};
  for(const k of keys??[]) out[k==="colorHex"?"color":k]=userValue;
  return out;
}
