import { metrics, validate } from "./responses.mjs";

const frequencies = values=>Object.fromEntries([...new Set(values)].map(v=>[v,values.filter(x=>x===v).length]).sort((a,b)=>b[1]-a[1]));
function stats(values) {
  const sorted = [...values].sort((a,b)=>a-b),n=values.length;
  return n ? {mean:values.reduce((a,b)=>a+b,0)/n,median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2} : null;
}
// Nominal Krippendorff alpha over cases with at least two votes.
// A case with n reviewers contributes n coincidences, not n*(n-1).
export function agreement(groups) {
  const eligible=groups.filter(g=>g.length>=2),votes=eligible.flat();
  let pairs=0, different=0, weighted=0;
  for(const g of eligible) {
    const n=g.length;
    const disagree=Object.values(frequencies(g)).reduce((a,k)=>a+k*(n-k),0);
    different+=disagree/2;
    pairs+=n*(n-1)/2;
    weighted+=disagree/(n-1);
  }
  const chance=Object.values(frequencies(votes)).reduce((a,k)=>a+k*(votes.length-k),0)/(votes.length-1);
  return {sharedCases:eligible.length,pairs,disagreement:pairs?different/pairs:null,
    nominalAlpha:chance>0?1-weighted/chance:null};
}

export function analyse(cases,packets,rows) {
  const votes=new Map(cases.map(c=>[c.id,[]]));
  const buckets=new Map();
  const seen=new Set();
  for(const r of rows) {
    const packet=packets[r.reviewer];
    if(!packet?.publicData) throw Error("Unknown reviewer");
    validate([r],packet.publicData);
    const id=r.reviewer+"/"+r.id;
    if(seen.has(id)) throw Error("Duplicate review: "+id);
    seen.add(id);
    const s=cases.find(x=>x.id===r.id),order=packet.key[r.id];
    const winner=["A","B"].includes(r.choice)?order[r.choice==="A"?0:1]:r.choice;
    votes.get(s.id).push(winner);
    order.forEach((idx,side)=>{
      const candidate=s.candidates[idx];
      const outcome=typeof winner==="number"?(winner===idx?"won":"lost"):winner;
      const labels=["all","occasion/"+s.occasion,"size/"+s.size,"group/"+s.group,"metadata/"+s.quality,
        "mode/"+candidate.mode,"design/"+s.design,"design/"+s.design+"/"+(s.design==="modes"?candidate.mode:idx?"alternative":"primary"),
        ...new Set(candidate.ids.map(key=>"category/"+s.inventory.find(p=>p.id===key).category))];
      for(const label of labels) {
        if(!buckets.has(label)) buckets.set(label,[]);
        buckets.get(label).push({outcome,ratings:metrics.map(m=>r[(side?"B_":"A_")+m])});
      }
    });
  }
  /** @type {Record<string, {appearances:number,counts:Record<string,number>,winShare:number,ratings:Record<string,ReturnType<typeof stats>>}>} */
  const breakdown={};
  for(const [label,entries] of buckets) {
    const counts=frequencies(entries.map(e=>e.outcome));
    breakdown[label]={appearances:entries.length,counts,winShare:(counts.won??0)/entries.length,
      ratings:Object.fromEntries(metrics.map((m,i)=>[m,stats(entries.map(e=>e.ratings[i]))]))};
  }
  const groups=[...votes.values()];
  const allThree=groups.every(g=>g.length>=3);
  return {humanStatus:!rows.length?"PENDING":allThree?"Three or more codes per case; confirm reviewer independence":"Partial coverage",
    responses:rows.length,reviewerCodes:new Set(rows.map(r=>r.reviewer)).size,
    casesWithThree:groups.filter(g=>g.length>=3).length,coverage:frequencies(groups.map(g=>g.length)),
    pairwise:rows.length?Object.fromEntries(["A","B","equal","neither"].map(k=>[k,rows.filter(r=>r.choice===k).length/rows.length])):null,
    agreement:agreement(groups),rejectionReasons:frequencies(rows.filter(r=>r.choice==="neither"&&r.reason).map(r=>r.reason)),
    concerns:frequencies(rows.map(r=>r.reason).filter(Boolean)),breakdown,
    perCase:Object.fromEntries([...votes].map(([id,v])=>[id,frequencies(v)])),
    functional:cases.flatMap(s=>s.candidates.flatMap((c,i)=>c.violations.map(reason=>({id:s.id,candidate:i,reason}))))};
}
