// Shared by the offline page and the coordinator. No browser storage.
export const metrics = ["wearability","coherence","occasion","overall"];
export const reasons = ["","Colour","Proportions","Prints","Texture","Footwear","Occasion","Weather","Personal taste","Missing detail","Other"];
export const headers = ["batch","reviewer","id","choice",...["A","B"].flatMap(k=>metrics.map(m=>k+"_"+m)),"reason","comment"];

export function validate(rows,packet) {
  if(!Array.isArray(rows)||!rows.length) throw Error("No responses");
  const allowed = new Set(packet.cards.map(c=>c.id));
  for(const row of rows) {
    if(!row || Object.keys(row).length!==headers.length || !headers.every(k=>Object.hasOwn(row,k)) ||
      row.batch!==packet.batch || row.reviewer!==packet.reviewer || !allowed.delete(row.id) ||
      !["A","B","equal","neither"].includes(row.choice) ||
      !headers.slice(4,12).every(k=>Number.isInteger(row[k])&&row[k]>=1&&row[k]<=5) ||
      !reasons.includes(row.reason) || typeof row.comment!=="string" || row.comment.length>1000)
      throw Error("Invalid, duplicated or mismatched response. Check the batch, reviewer and ratings.");
  }
  return rows;
}

// CSV comments are JSON strings inside a quoted cell. This preserves newlines,
// quotes and commas and prevents a comment from becoming a spreadsheet formula.
export function encode(rows,format) {
  if(format==="json") return JSON.stringify(rows,null,2);
  const quote = v=>'"'+String(v).replaceAll('"','""')+'"';
  return [headers.join(","),...rows.map(row=>headers.map(k=>
    quote(k==="comment"?JSON.stringify(row[k]):row[k])).join(","))].join("\r\n");
}

export function decode(input,format,packet) {
  if(format==="json") return validate(JSON.parse(input),packet);
  if(format!=="csv") throw Error("Use CSV or JSON");
  const lines=input.trim().split(/\r?\n/);
  if(lines.shift()!==headers.join(",")) throw Error("Unexpected CSV header");
  const rows=lines.map(line=>{
    const cells=Array.from(line.matchAll(/"((?:[^"]|"")*)"/g));
    if(cells.length!==headers.length || cells.map(c=>c[0]).join(",")!==line) throw Error("Invalid CSV row");
    return Object.fromEntries(cells.map((cell,i)=>{
      const v=cell[1].replaceAll('""','"');
      return [headers[i], i===13?JSON.parse(v):i>=4&&i<12&&/^[1-5]$/.test(v)?Number(v):v];
    }));
  });
  return validate(rows,packet);
}
