import { readFileSync,writeFileSync,mkdirSync,existsSync,lstatSync } from "node:fs";
import { join, resolve } from "node:path";
import { cases,packet, sparseChecks, diagnostics } from "./cases.mjs";
import { analyse } from "./analysis.mjs";
import { decode } from "./responses.mjs";

export function page(data) {
  const read = name=>readFileSync(join("scripts","fashion-evaluation",name),"utf8");
  return read("review.html").replace("/*CODEC*/",()=>read("responses.mjs"))
    .replace("/*PACKET*/",()=>JSON.stringify(data).replaceAll("<","\\u003c"));
}

const json=value=>JSON.stringify(value,null,2);
export function run([action,name,...args]) {
  if(!/^[a-zA-Z0-9_-]{1,40}$/.test(name??"")) throw Error("Supply a simple batch name");
  const root=resolve("evaluation-local",name);
  const file=(...parts)=>join(root,...parts);
  if(action==="build"){
    if(existsSync(root)) throw Error("Batch already exists. Use a new name.");
    const rows=cases(),images={},manifest=[];
    const folder=resolve("evaluation-local","approved-images");
    for(const s of rows)for(const item of s.inventory) {
      const id=s.id+"/"+item.id, path=s.id+"-"+item.id+".png";
      const used=s.candidates.some(c=>c.ids.includes(item.id));
      const image=join(folder,path);
      if(used && existsSync(image)){
        if(lstatSync(folder).isSymbolicLink() || !lstatSync(image).isFile()) throw Error("Use regular local files");
        const bytes=readFileSync(image);
        if(bytes.length>500000||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a") throw Error("Expected a small PNG: "+path);
        images[id]="data:image/png;base64,"+bytes.toString("base64");
      }
      manifest.push({id,name:item.name,color:item.color,path,used,attached:Boolean(images[id])});
    }
    const reviewers=args.length?args:["R01","R02","R03"];
    if(new Set(reviewers.map(r=>r.toUpperCase())).size!==reviewers.length || reviewers.length<3)
      throw Error("Use at least three distinct anonymous codes");
    const packets=Object.fromEntries(reviewers.map(r=>[r,packet(rows,name,r,images)]));
    const keys={};
    mkdirSync(file("review"),{recursive:true});
    mkdirSync(file("private"));
    for(const [r,p] of Object.entries(packets)){
      writeFileSync(file("review","review-"+r+".html"),page(p.publicData));
      keys[r]={key:p.key,publicData:{...p.publicData,cards:p.publicData.cards.map(({id})=>({id}))}};
    }
    writeFileSync(file("private","cases.json"),json(rows));
    writeFileSync(file("private","keys.json"),json(keys));
    writeFileSync(file("private","image-manifest.json"),json(manifest));
    writeFileSync(file("private","sparse-probes.json"),json(sparseChecks()));
    writeFileSync(file("private","baseline.json"),json({...analyse(rows,keys,[]),diagnostics:diagnostics(rows)}));
    console.log(root,rows.length,"pairs",reviewers.length,"review packets",Object.keys(images).length,"images");
  } else if(action==="analyse") {
    if(!args.length) throw Error("Supply completed JSON or CSV files");
    const load=n=>JSON.parse(readFileSync(file("private",n+".json"),"utf8"));
    const rows=load("cases"),packets=load("keys");
    const responses=args.flatMap(path=>{
      const content=readFileSync(path,"utf8");
      for(const p of Object.values(packets)){
        try{return decode(content,path.split(".").pop().toLowerCase(),p.publicData)}catch{ /* try another reviewer */ }
      }
      throw Error("Invalid file, reviewer or batch: "+path);
    });
    const summary=analyse(rows,packets,responses);
    const output=file("private","results-"+Date.now()+".json");
    writeFileSync(output,json({summary,responses}),{flag:"wx"});
    console.log(output,summary.humanStatus);
  } else throw Error("Choose build or analyse");
}
