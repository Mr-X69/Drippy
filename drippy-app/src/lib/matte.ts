// Estimate a studio backdrop from all four borders. Refuse busy backgrounds
// instead of guessing. A narrow transition band keeps antialiased edges.
export function matte(p:Uint8ClampedArray,w:number,h:number){
  if(Math.min(w,h)<48)return;
  const border:number[]=[];
  for(let x=0;x<w;x+=3)border.push(x*4,((h-1)*w+x)*4);
  for(let y=0;y<h;y+=3)border.push(y*w*4,(y*w+w-1)*4);
  const bg=[0,1,2].map(k=>border.map(i=>p[i+k]).sort((a,b)=>a-b)[border.length>>1]);
  const distance=(i:number)=>Math.max(Math.abs(p[i]-bg[0]),Math.abs(p[i+1]-bg[1]),Math.abs(p[i+2]-bg[2]));
  const transparent=border.filter(i=>p[i+3]<10).length>border.length*.95;
  if(!transparent && border.filter(i=>distance(i)>24).length>border.length*.06)return;
  // Keep near-white motifs enclosed by darker fabric. Only clear internal
  // holes on a close colour match, using a wider tolerance at the perimeter.
  const outside=new Uint8Array(w*h);
  if(!transparent){
    const q=new Uint32Array(w*h);
    let tail=0;
    function add(i:number){
      if(!outside[i]&&distance(i*4)<8){outside[i]=1;q[tail++]=i;}
    }
    for(const i of border)add(i/4);
    for(let j=0;j<tail;j++){
      const i=q[j];
      if(i%w)add(i-1);
      if(i%w<w-1)add(i+1);
      if(i>=w)add(i-w);
      if(i<w*(h-1))add(i+w);
    }
  }
  let count=0;
  const bins=new Map<number,number>();
  for(let i=0;i<p.length;i+=4){
    if(!transparent){
      const edge=outside[i/4];
      p[i+3]=Math.min(p[i+3],edge?0:Math.max(0,(distance(i)-3)*52));
    }
    if(p[i+3]<230)continue;
    count++;
    const k=(p[i]>>4)*256+(p[i+1]>>4)*16+(p[i+2]>>4);
    bins.set(k,(bins.get(k)??0)+1);
  }
  if(count<w*h*.05||count>w*h*.92||border.filter(i=>p[i+3]>128).length>border.length*.12)return;
  return [...bins].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,n])=>({
    hex:"#"+[k>>8,(k>>4)&15,k&15].map(c=>(16*c+8).toString(16).padStart(2,"0")).join(""),
    share:Math.round(n*100/count)
  }));
}
