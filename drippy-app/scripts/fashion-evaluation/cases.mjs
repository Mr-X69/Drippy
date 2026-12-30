import { createHash } from "node:crypto";
import { scenarios } from "../../tests/fixtures/fashion-evaluation/capsules.mjs";
import { generateDeterministicOutfit } from "../../src/lib/outfit-engine.ts";
import { describeColor } from "../../src/lib/colors.ts";

const hash = value => createHash("sha256").update(value).digest("hex");
const signature = c=>c.ids.join("-");
const roles = {top:"tops",bottom:"bottoms",footwear:"shoes",outerwear:"outerwear",accessory:"accessories",one_piece:"one-piece"};

export function inspect(s,c) {
  const errors = [];
  const items = c.ids.map(id=>s.inventory.find(p=>p.id===id));
  if (items.some(p=>!p)) return ["unknown ID"];
  const has = role=>c.roles.includes(role);
  if (new Set(c.ids).size!==items.length || new Set(c.roles).size!==items.length ||
      items.some((p,i)=>roles[c.roles[i]]!==p.category)) errors.push("role mismatch");
  if (has("one_piece") ? has("top")||has("bottom") : !has("top")||!has("bottom")) errors.push("incomplete base");
  if (has("footwear")===c.partial || (s.rules.gym && c.partial)) errors.push("invalid partial");
  if (items.some(p=>p.laundryStatus==="in_wash")) errors.push("laundry");
  if (!s.locks.every(id=>c.ids.includes(id))) errors.push("missing lock");
  const shoe = items.find(p=>p.category==="shoes");
  const facts = s.facts[shoe?.id] ?? [];
  if (s.rules.gym && items.some(p=>["tops","bottoms","shoes"].includes(p.category)&&!s.facts[p.id].includes("sport")))
    errors.push("non-training kit");
  if ((s.occasion==="formal" || s.rules.closed) && facts.includes("open")) errors.push("open leisure footwear");
  if (s.rules.closed && !shoe) errors.push("closed footwear missing");
  if (s.rules.waterproof && !facts.includes("dry")) errors.push("required waterproof footwear missing");
  return errors;
}

function propose(s,mode,options={}) {
  const footwear=s.rules.closed?"closed":s.rules.waterproof?"waterproof":"any";
  const result = generateDeterministicOutfit({inventory:s.inventory,weather:s.weather,occasion:s.occasion,
    requiredItemIds:s.locks,activity:{footwear},mode,...options});
  if(!result.outfit) return null;
  const {pieces,isPartial,reasoning,breakdown} = result.outfit;
  const c = {mode,ids:pieces.map(p=>p.item.id),roles:pieces.map(p=>p.role),partial:isPartial,reasoning,breakdown};
  return {...c,violations:inspect(s,c)};
}

export function evaluateScenarios() {
  return scenarios.map((s,i)=>{
    const everyday = propose(s,"everyday"), creative = propose(s,"creative");
    if (!everyday || !creative) return {...s,design:"refused",primary:{everyday,creative},candidates:[]};
    const a = i%2 ? creative : everyday;
    let b = i%2 ? everyday : creative;
    let design = "modes";
    if(signature(a)===signature(b)) {
      // Compare against the actual regenerate action. When this repeats,
      // try a different unlocked anchor without changing the underlying stock.
      b = propose(s,a.mode,{replaceOutfit:a.ids});
      design = "regenerate";
      if(!b || signature(a)===signature(b)) {
        design = "anchor";
        b = null;
        for(const p of s.inventory) {
          if(a.ids.includes(p.id)||p.laundryStatus==="in_wash") continue;
          const candidate = propose(s,a.mode,{anchorItemId:p.id});
          if(candidate) { b = candidate; break; }
        }
      }
    }
    if(!b || signature(a)===signature(b)) return {...s,design:"single",primary:{everyday,creative},candidates:[a]};
    return {...s,design,primary:{everyday,creative},candidates:[a,b]};
  });
}

export function cases() {
  return evaluateScenarios().filter(s=>s.candidates.length===2);
}

// Availability of evidence, not a score for taste or accuracy.
export function diagnostics(rows) {
  return rows.flatMap(s=>s.candidates.map((c,index)=>{
    const parts=c.ids.map(id=>s.inventory.find(p=>p.id===id));
    const unresolved=parts.filter(p=>!describeColor(p.color)).map(p=>p.color);
    return {id:s.id,index,design:s.design,mode:c.mode,group:s.group,partial:c.partial,
      violations:c.violations,unresolved,tooFewColors:parts.length-unresolved.length<2,
      hasRecordedPrint:parts.some(p=>!!p.pattern),noStyle:parts.every(p=>!p.style),
      coldWithoutLayer:s.climateKey==="cold"&&!c.roles.includes("outerwear")};
  }));
}

// These two original sparse inventories failed to generate a pair. Keep the
// refusals visible alongside the explicitly labelled versions sent for review.
export function sparseChecks() {
  return scenarios.filter(s=>["F016","F035"].includes(s.id)).map(s=>{
    const inventory=s.inventory.map(item=>({...item,style:undefined,formality:undefined,pattern:undefined}));
    const result=generateDeterministicOutfit({inventory,occasion:s.occasion,weather:s.weather});
    return {id:s.id,inventory,success:result.success,reason:result.error};
  });
}

export function packet(rows,seed,reviewer,images={}) {
  if(!/^[A-Za-z0-9_-]{1,32}$/.test(reviewer)) throw Error("Use an anonymous code");
  const batch = hash(JSON.stringify([seed,rows,images])).slice(0,16);
  /** @type {Record<string, number[]>} */
  const key = {};
  const shuffled = rows.slice().sort((x,y)=>hash(seed+reviewer+x.id).localeCompare(hash(seed+reviewer+y.id)));
  const cards = shuffled.map(s=>{
    const flip = parseInt(hash([batch,reviewer,s.id].join("/"))[0],16)%2;
    key[s.id] = [flip,1-flip];
    const looks = key[s.id].map(k=>{
      const c = s.candidates[k];
      return {partial:c.partial,pieces:c.ids.map(id=>{
        const {name,category,color,pattern,style} = s.inventory.find(p=>p.id===id);
        return {name,category,color,swatch:describeColor(color)?.hex,pattern,style,photo:images[s.id+"/"+id]};
      })};
    });
    // Do not compare an illustrated look to an unillustrated one.
    if(!looks.every(l=>l.pieces.every(p=>p.photo))) {
      for(const look of looks) for(const p of look.pieces) p.photo=undefined;
    }
    return {id:s.id,occasion:s.occasion,brief:s.brief,weather:s.weather,looks};
  });
  return {key,publicData:{batch,reviewer,cards}};
}
