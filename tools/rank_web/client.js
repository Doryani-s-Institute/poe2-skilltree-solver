const ranking=(()=>{
 "use strict";
 const source=__WORKER__;
 const catalogue=host.JewelCatalogue;
 const maxSize=8*1024*1024;
 async function character(raw,signal) {
  if(typeof raw!=="string"||raw.length>10000000)throw Error("角色输入为空或过大");
  let xml=raw.trim();
  if(!xml.startsWith("<")){
   if(!/^[A-Za-z0-9_+/=\s-]+$/.test(xml))throw Error("请粘贴完整 PoB2 码或 XML，暂不接受网址");
   try{
    const encoded=xml.replace(/\s/g,"").replaceAll("-","+").replaceAll("_","/");
    const bytes=Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    const chunks=[];
    let size=0;
    for(;;){
     signal?.throwIfAborted();
     const {value,done}=await reader.read();
     if(done)break;
     if((size+=value.length)>maxSize){await reader.cancel();throw Error("角色文件过大")}
     chunks.push(value);
    }
    xml=await new Blob(chunks).text();
   }catch(err){signal?.throwIfAborted();throw Error("PoB2 码损坏或解压后超过 8 MB")}
  }
  if(xml.length>maxSize||/<!DOCTYPE|<!ENTITY/.test(xml))throw Error("不支持此 XML 文件");
  const doc=new DOMParser().parseFromString(xml,"application/xml"), root=doc.documentElement;
  if(root.nodeName!=="PathOfBuilding2"||doc.querySelector("parsererror")||!root.querySelector("Build")||!root.querySelector("Skills"))
   throw Error("请导入带技能的完整 PoB2 角色，无法使用纯天赋码");
  const tree=root.querySelector("Tree");
  const spec=tree?.querySelectorAll("Spec")[(Number(tree.getAttribute("activeSpec"))||1)-1];
  if(spec?.getAttribute("treeVersion")!=="1_0")throw Error("当前内核仅支持 PoE2 1.0 天赋树，请先用本地 PoB2 转换");
  return xml;
 }
 function query(q){
  const hero=q.type===6, [low,high]=hero?[100,8000]:[79,30977];
  const leaders=hero?["Vorana","Medved","Olroth"]:["Amanamu","Kulemak","Kurgal","Tecrod","Ulaman"];
  const {min=low,max=high,leader=leaders[0],socket=0,target="",sort="dps",overrides=[],landings=overrides.map(()=>0),top=100}=q;
  const sockets=catalogue.sockets.filter(s=>socket===0||s.id===socket||s.code===socket);
  const count=target?(q.count??1):0;
  if(![6,7].includes(q.type)||!leaders.includes(leader)||!sockets.length||!["dps","ehp"].includes(sort)||
    ![min,max,top,count].every(Number.isInteger)||min<low||max>high||max<min||top<1||top>100||
    target&&(count<1||count>99||!(hero?/^kalguur_notable(?:[1-9]|[12]\d|3[0-7])$/:/^abyss_notable_(?:[1-9]|1\d|2[013-9]|30)$/).test(target)))throw Error("请检查领袖、种子区间与普通目标");
  const mods=overrides.map(id=>catalogue.overrides.find(m=>m.id===id));
  if(mods.length>(hero?0:2)||mods.some(m=>!m)||new Set(overrides).size!==mods.length||
     landings.length!==mods.length||landings.some(n=>n!==0&&(!socket||!sockets[0].nodes.includes(n)))||
     (landings[0]&&landings[0]===landings[1]))throw Error("亵渎词缀或落点无效");
  const item=["Rarity: UNIQUE",hero?"Heroic Tragedy":"Undying Hate","Timeless Jewel","Limited to: 1 Historic","Radius: Very Large","Implicits: 0",
    hero?"Remembrancing "+min+" songworthy deeds by the line of "+leader:"Glorifying the defilement of "+min+" souls in tribute to "+leader,
    "Passives in radius are Conquered by the "+(hero?"Kalguur":"Abyssals"),"Historic",
    ...mods.map(m=>"One Conquered Notable Passive Skill becomes "+m.en[0])].join("\n");
  return {type:q.type,leader,min,max,sort,sockets,target,count,overrides,landings,top,item};
 }
 function merge(parts,q) {
  const first=parts[0];
  if(parts.length===1)return first;
  for(const p of parts) {
   for(const key of ['pob_version','tree_version','metric','sort','scanned','sockets','existing'])
    if(p[key]!==first[key])throw Error('并行查询条件不一致');
   for(const key of ['dps','ehp','skill'])if(p.baseline[key]!==first.baseline[key])throw Error('并行角色基准不一致');
  }
  const top=(key,field)=>parts.flatMap(p=>p[key]).sort((a,b)=>b[field]-a[field]||a.socket-b.socket||a.seed-b.seed).slice(0,q.top);
  const sum=key=>parts.reduce((n,p)=>n+p[key],0);
  if(sum('total')>first.scanned || (!q.target && !q.overrides.length && sum('total')!==first.scanned))
   throw Error('种子分组数量与扫描结果不一致');
  return {...first,rows:top('rows',q.sort),other:top('other',q.sort==='dps'?'ehp':'dps'),
    ...(first.observed?{observed:parts.flatMap(p=>p.observed)}:{}),total:sum('total'),calculations:sum('calculations')};
 }
 // Only the empty engine is prepared. Never share a worker after a request.
 let prepared=null,expiry;
 const init=()=>({wasm,archive,blocks:order.map(id=>host.JewelBlocks[id])});
 const makeURL=()=>URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
 function releaseStatic(){
  clearTimeout(expiry);
  if(prepared) prepared.terminate();
  prepared=null;
 }
 function prepareRank(){
  if(prepared || !(navigator.deviceMemory>=8))return;
  const url=makeURL();
  try{
   const worker=prepared=new Worker(url,{name:"PoB2 empty rank engine"});
   worker.onerror=worker.onmessage=()=>{ if(prepared===worker)releaseStatic(); };
   worker.postMessage({...init(),warm:true});
   expiry=setTimeout(releaseStatic,30000);
  }catch{releaseStatic()}finally{URL.revokeObjectURL(url)}
 }
 host.addEventListener?.("pagehide",releaseStatic);
 async function run(raw,q,progress,signal){
  signal?.throwIfAborted();
  progress?.("正在读取角色…");
  const xml=await character(raw,signal);
  signal?.throwIfAborted();
  // No private build enters a worker until rank is requested. Large, single-socket
  // scans can share an imported state when the browser reports ample memory.
  const parts=q && !q.sq && q.max-q.min>=1000 && q.sockets.length===1 && navigator.hardwareConcurrency>=8 && navigator.deviceMemory>=8 ? 3 : 1;
  progress?.("正在启动本机 WASM 内核…");
  signal?.throwIfAborted();
  const warm=prepared;
  prepared=null;
  clearTimeout(expiry);
  const url=makeURL();
  const workers=[],cleanups=[];
  let finished=false;
  try {
   const result=await Promise.all(Array.from({length:parts},(_,shard)=>new Promise((resolve,reject)=>{
    const worker=(!shard && warm) || new Worker(url,{name:"PoB2 0.28.0"});
    workers.push(worker);
    const abort=()=>reject(new DOMException("已取消","AbortError"));
    signal?.addEventListener("abort",abort,{once:true});
    cleanups.push(()=>signal?.removeEventListener("abort",abort));
    worker.onerror=e=>reject(Error(e.message||"WASM 内核启动失败"));
    worker.onmessage=({data})=>{
     if(data.frame){
      try{
       if(shard!==0 || workers.length!==parts)throw Error("并行内核启动不完整");
       for(const peer of workers.slice(1))peer.postMessage({image:data.frame});
      }catch(e){reject(e)}
      return;
     }
     if(data.progress){if(!shard)progress?.(data.progress);return}
     signal?.removeEventListener("abort",abort);
     worker.terminate();
     if(data.error)reject(Error(data.error));else resolve(data.out);
    };
    const args={xml:shard?null:xml,query:q&&{...q,parts,shard}};
    worker.postMessage(!shard && warm ? {resume:true,...args} : {...init(),...args});
   })));
   return merge(result,q);
  } finally {
   finished=true;
   cleanups.forEach(fn=>fn());
   workers.forEach(w=>w.terminate());
   URL.revokeObjectURL(url);
  }
 }
 // Only the last pair of rankings lives in this page. No character code is
 // retained in the cache. Fingerprint the entire build and normalized query.
 let last=null, generation=0;
 function clearRankCache(){last=null;generation++}
 host.addEventListener?.("pagehide",clearRankCache);
 async function rank(req,progress,signal){
  signal?.throwIfAborted();
  const raw=req.build;
  if(typeof raw!=="string"||raw.length>10000000)throw Error("角色输入为空或过大");
  const q=query(req);
  q.overrides=q.overrides.slice();q.landings=q.landings.slice();
  const {sort,...fields}=q;
  const ticket=++generation;
  const key=host.crypto?.subtle?new Uint8Array(await host.crypto.subtle.digest("SHA-256",
      new TextEncoder().encode(JSON.stringify([raw,fields])))).join("."):null;
  signal?.throwIfAborted();
  if(key && last?.key===key){
   progress?.("已切换排序，沿用同一角色与完整种子区间的计算结果");
   signal?.throwIfAborted();
   return structuredClone({...last[sort],reused:true});
  }
  const {other,...out}=await run(raw,q,progress,signal);
  signal?.throwIfAborted();
  // Keep the desktop bridge's full result shape for both sort orders.
  const mods=q.overrides.map(id=>catalogue.overrides.find(mod=>mod.id===id));
  for(const row of [...out.rows,...other]){
   if(row.landings.length!==mods.length)throw Error("亵渎落点数量不完整");
   row.placements=row.landings.map((node,i)=>{
    const name=catalogue.names[node];
    if(!name)throw Error("缺少亵渎落点名称");
    return {node,name,replacement:mods[i].name};
   });
  }
  if(key && generation===ticket){
   const opposite=sort==="dps"?"ehp":"dps";
   last={key,[sort]:structuredClone(out),[opposite]:{...structuredClone(out),rows:other,sort:opposite}};
  }
  return out;
 }
 return {calc:(raw,progress,signal)=>run(raw,null,progress,signal),
  rank,prepareRank,clearRankCache};
})();
