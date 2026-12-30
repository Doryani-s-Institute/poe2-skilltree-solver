// One equipment source per binding. A new import or manual refresh re-reads
// the PoB cache. A passive edit must never swap equipment under the user.
(function(host){
"use strict";
const DB_NAME="poe2-squire-gear",STORE_NAME="handles",HANDLE_KEY="pob2-cache";
const CACHE_NAME="poe_api_response.json";
const slots=["Weapon 1","Weapon 2","Helmet","Body Armour","Gloves","Boots"];
const fail="请在 PoB2 导入该角色的装备与技能，更新 poe_api_response.json 后重新计算。";
const needConnect="请点「关联 PoB2 缓存」，选择 PoB2 目录里的 poe_api_response.json。下次有读取权限时会自动匹配。";
const needReconnect="已记住 poe_api_response.json，请点「恢复读取权限」或重新选择文件。";
let handle=null,state="none",restored=false,epoch=0,inFlightRestore=null,writeQueue=Promise.resolve();
const attr=(node,key)=>node?.getAttribute(key)||"";
const digest=async (text,algo)=>Array.from(new Uint8Array(await (host.crypto||crypto).subtle.digest(algo,new (host.TextEncoder||TextEncoder)().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
const validHandle=h=>!!h&&typeof h==="object"&&h.name===CACHE_NAME&&(h.kind===undefined||h.kind==="file")&&typeof h.getFile==="function";
const fileStamp=file=>Number.isFinite(file?.lastModified)&&Number.isFinite(file?.size)?file.lastModified+":"+file.size:"";
function openDB(){
 return new Promise(resolve=>{
  const idb=host.indexedDB;
  if(!idb||typeof idb.open!=="function")return resolve(null);
  let settled=false;
  const done=v=>{if(!settled){settled=true;resolve(v);}};
  try{
   const req=idb.open(DB_NAME,1);
   if(!req)return done(null);
   req.onupgradeneeded=()=>{
    try{
     const db=req.result;
     if(!db.objectStoreNames.contains(STORE_NAME))db.createObjectStore(STORE_NAME);
    }catch{}
   };
   req.onsuccess=()=>done(req.result||null);
   req.onerror=()=>done(null);
   req.onblocked=()=>done(null);
  }catch{
   done(null);
  }
 });
}
function idbGet(){
 return openDB().then(db=>{
  if(!db)return null;
  return new Promise(resolve=>{
   let settled=false,val=null;
   const done=v=>{if(!settled){settled=true;try{db.close?.();}catch{}resolve(v);}};
   try{
    const tx=db.transaction(STORE_NAME,"readonly");
    const req=tx.objectStore(STORE_NAME).get(HANDLE_KEY);
    req.onsuccess=()=>{val=req.result??null;};
    req.onerror=()=>done(null);
    tx.oncomplete=()=>done(val);
    tx.onerror=()=>done(null);
    tx.onabort=()=>done(null);
   }catch{
    done(null);
   }
  });
 });
}
function idbWrite(action,value){
 return openDB().then(db=>{
  if(!db)return false;
  return new Promise(resolve=>{
   let settled=false;
   const done=v=>{if(!settled){settled=true;try{db.close?.();}catch{}resolve(v);}};
   try{
    const tx=db.transaction(STORE_NAME,"readwrite");
    const store=tx.objectStore(STORE_NAME);
    const req=action==="put"?store.put(value,HANDLE_KEY):store.delete(HANDLE_KEY);
    if(req)req.onerror=()=>done(false);
    tx.oncomplete=()=>done(true);
    tx.onerror=()=>done(false);
    tx.onabort=()=>done(false);
   }catch{
    done(false);
   }
  });
 });
}
function persistHandle(next,gen){
 if(!validHandle(next))return Promise.resolve(false);
 const task=writeQueue.then(()=>gen===epoch?idbWrite("put",next):false).catch(()=>false);
 writeQueue=task;
 return task;
}
function forgetHandle(){
 const task=writeQueue.then(()=>idbWrite("delete")).catch(()=>false);
 writeQueue=task;
 return task;
}
async function checkPermission(h){
 if(!validHandle(h))return "denied";
 if(typeof h.queryPermission!=="function")return "granted";
 try{
  const p=await h.queryPermission({mode:"read"});
  return p==="granted"||p==="prompt"||p==="denied"?p:"denied";
 }catch{
  return "denied";
 }
}
async function handleNotAllowed(cur,gen){
 if(gen!==epoch||cur!==handle)return "none";
 if(typeof cur.queryPermission==="function"){
  const p=await checkPermission(cur);
  if(gen!==epoch||cur!==handle)return "none";
  if(p==="prompt"){state="prompt";return "prompt";}
 }else if(typeof cur.requestPermission==="function"){
  state="prompt";
  return "prompt";
 }
 handle=null;
 state="none";
 return "none";
}
function restore(gen){
 if(host.mygo?.call||restored)return Promise.resolve(null);
 if(inFlightRestore)return inFlightRestore;
 const task=(async()=>{
  try{
   await writeQueue;
   if(gen!==epoch)return null;
   const saved=await idbGet();
   if(gen!==epoch)return null;
   if(!validHandle(saved)){restored=true;handle=null;state="none";return null;}
   const perm=await checkPermission(saved);
   if(gen!==epoch)return null;
   restored=true;
   if(perm==="granted"){handle=saved;state="ready";return perm;}
   if(perm==="prompt"){handle=saved;state="prompt";return perm;}
   handle=null;
   state="none";
   return perm;
  }catch{
   if(gen===epoch){restored=true;handle=null;state="none";}
   return null;
  }finally{
   if(inFlightRestore===task)inFlightRestore=null;
  }
 })();
 inFlightRestore=task;
 return task;
}
function identity(doc){
 const items=doc.querySelector("Items"),set=attr(items,"activeItemSet")||"1";
 const equipped=[...items.querySelectorAll("ItemSet")].find(x=>attr(x,"id")===set)||items;
 const active=new Set([...equipped.querySelectorAll(":scope > Slot")].map(x=>attr(x,"itemId")));
 const ids=[];
 for(const item of items.querySelectorAll(":scope > Item")){
  if(!active.has(attr(item,"id")))continue;
  const id=item.textContent.match(/^\s*Unique ID:\s*([a-f0-9]{64})\s*$/mi)?.[1];
  if(id)ids.push(id);
 }
 return {hash:attr(doc.querySelector("Import"),"lastCharacterHash").toLowerCase(),
  name:attr(doc.querySelector("Build"),"characterName"),ids:[...new Set(ids)]};
}
function embedded(doc,level){
 const skills=doc.querySelector("Skills"),items=doc.querySelector("Items");
 const active=[...skills.querySelectorAll("SkillSet")].find(s=>attr(s,"id")===(attr(skills,"activeSkillSet")||"1"))||skills;
 const gems=[...active.querySelectorAll('Gem[skillId="SquireCompanionPlayer"]')].filter(g=>attr(g,"enabled")!=="false"&&attr(g.parentNode,"enabled")!=="false");
 if(gems.length!==1)return;
 const key=attr(gems[0],"skillMinionItemSet");
 if(!/^[1-9]\d*$/.test(key)||key===(attr(items,"activeItemSet")||"1"))return;
 const set=[...items.querySelectorAll("ItemSet")].find(s=>attr(s,"id")===key);
 if(!set)return;
 const refs=[...set.querySelectorAll("Slot")].filter(s=>Number(attr(s,"itemId"))>0);
 const names=refs.map(s=>attr(s,"name"));
 if(!slots.every(s=>names.includes(s)))return;
 const valid=names.filter(n=>slots.includes(n)||slots.some(s=>n.startsWith(s+" Jewel Socket ")));
 return {slots:Object.fromEntries(valid.map(s=>[s,true])),set:Number(key),level,note:"已读取角色码内绑定的侍从装备组 #"+key};
}
async function fromResponse(raw,id,date){
 const c=raw?.character||raw;
 if(raw?.historical||raw?.partial||c?.partial||c?.historical||!Array.isArray(c?.squire)||!Array.isArray(c.equipment)||!c.name)throw Error(fail);
 const matched=id.ids.filter(i=>c.equipment.some(x=>x.id===i)).length;
 if((id.name&&c.name.toLowerCase()!==id.name.toLowerCase())||
    (id.hash&&await digest(c.name,"SHA-1")!==id.hash)||(!id.name&&!id.hash&&matched<3))
  throw Error("缓存与角色身份不匹配。"+fail);
 return {squire:c.squire,level:c.level,matched,date};
}
async function load(xml,manual){
 if(manual?.schema)return {};
 const doc=new (host.DOMParser||DOMParser)().parseFromString(xml,"application/xml");
 if(!doc.querySelector('Gem[skillId="SquireCompanionPlayer"]')||!doc.querySelector("Items"))return {};
 const level=Number(attr(doc.querySelector("Build"),"level"));
 if(!manual){
  const builtIn=embedded(doc,level);
  if(builtIn)return builtIn;
 }
 try{
  const id=identity(doc);
  let found,stamp;
  if(manual){
   found=await fromResponse(manual,id,"手动文件");
  }else if(host.mygo?.call){
   found=JSON.parse(await host.mygo.call("AppService.SquireEquipment",JSON.stringify(id)));
   if(typeof found?.stamp==="string")stamp=found.stamp;
  }else{
   const gen=epoch;
   let perm;
   if(!handle&&!restored)perm=await restore(gen);
   if(gen!==epoch||!handle)return {note:host.showOpenFilePicker?needConnect:"请在「侍从装备」中选择 poe_api_response.json 或配套快照。"};
   const cur=handle;
   if(!perm)perm=await checkPermission(cur);
   if(gen!==epoch||cur!==handle)return {note:needConnect};
   if(perm==="prompt"){state="prompt";return {note:needReconnect};}
   if(perm!=="granted"){handle=null;state="none";return {note:needConnect};}
   state="ready";
   let file,text;
   try{
    file=await cur.getFile();
    if(gen!==epoch||cur!==handle)return {note:needConnect};
    if(file.size>4*1024*1024)throw Error(fail);
    stamp=fileStamp(file);
    text=await file.text();
   }catch(e){
    if(e?.name==="NotAllowedError"){
     const next=await handleNotAllowed(cur,gen);
     return {note:next==="prompt"?needReconnect:needConnect};
    }
    throw e;
   }
   if(gen!==epoch||cur!==handle)return {note:needConnect};
   found=await fromResponse(JSON.parse(text),id,new Date(file.lastModified).toLocaleString("zh-CN"));
   if(gen!==epoch||cur!==handle)return {note:needConnect};
  }
  if(!Number.isInteger(found?.level)||found.level<1||found.level>100||found.squire?.length!==6)throw Error(fail);
  const seen=new Set(),parts=new Set();
  for(const it of found.squire){
   if(!it?.id||seen.has(it.id)||parts.has(it.inventoryId)||!/^MercenaryCompanion(Weapon|Offhand|Helm|BodyArmour|Gloves|Boots)$/.test(it.inventoryId)||
      !it.baseType||!Number.isInteger(it.frameType)||it.identified===false)throw Error(fail);
   seen.add(it.id);parts.add(it.inventoryId);
  }
  const gear={schema:"pob-bridge.squire.v1",level,squire:found.squire,
    xml_sha256:await digest(xml.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n"),"SHA-256")};
  const out={gear,note:"已匹配 PoB2 缓存 · "+found.date+" · 玩家装备匹配 "+found.matched+" 件"};
  if(level!==found.level){
   out.levelWarning="缓存为 "+found.level+" 级，沿用缓存装备按 "+level+" 级试算，请核对是否换装。";
   out.note+=" · "+out.levelWarning;
  }
  if(typeof stamp==="string")out.stamp=stamp;
  return out;
 }catch(e){
  if(manual)throw e;
  // Capture the failed lookup before WASM starts so updates during calculation are noticed.
  let version;
  try{version=host.mygo?.call?await host.mygo.call("AppService.SquireCacheStamp"):await stamp()}catch{}
  return {note:"未能匹配本机侍从装备。"+fail,stamp:version};
 }
}
function resolve(xml,manual,session){
 if(!session)return load(xml,manual);
 return session.result||=load(xml,manual);
}
function status(){
 return state;
}
async function stamp(){
 if(host.mygo?.call||!handle||state!=="ready")return "";
 const cur=handle,gen=epoch;
 try{
  const perm=await checkPermission(cur);
  if(gen!==epoch||cur!==handle)return "";
  if(perm==="prompt"){state="prompt";return "";}
  if(perm!=="granted"){handle=null;state="none";return "";}
  const file=await cur.getFile();
  if(gen!==epoch||cur!==handle)return "";
  return fileStamp(file);
 }catch(e){
  if(gen===epoch&&cur===handle&&e?.name==="NotAllowedError")await handleNotAllowed(cur,gen);
  return "";
 }
}
async function connect(){
 if(typeof host.showOpenFilePicker!=="function")
  throw Error("当前浏览器不支持直接选择缓存文件，请改用手动导入。");
 const gen=epoch;
 const picked=await host.showOpenFilePicker({multiple:false,types:[{description:"PoB2 角色缓存",accept:{"application/json":[".json"]}}]});
 const next=picked?.[0];
 if(!validHandle(next))throw Error("请选择 PoB2 目录里的 poe_api_response.json。");
 if(gen!==epoch)return;
 const nextGen=++epoch;
 handle=next;
 state="ready";
 restored=true;
 inFlightRestore=null;
 if(!host.mygo?.call)await persistHandle(next,nextGen);
}
async function reconnect(){
 const cur=handle,gen=epoch;
 if(host.mygo?.call||!cur||typeof cur.requestPermission!=="function")
  throw Error("没有可恢复的 poe_api_response.json 授权，请重新选择文件。");
 let perm;
 try{
  perm=await cur.requestPermission({mode:"read"});
 }catch{
  if(gen===epoch&&cur===handle){handle=null;state="none";forgetHandle();}
  throw Error("已记住的 poe_api_response.json 授权不可用，请重新选择文件。");
 }
 if(gen!==epoch||cur!==handle)
  throw Error("缓存授权已重置，请重新选择 poe_api_response.json。");
 if(perm==="granted"){
  state="ready";
  return true;
 }
 if(perm==="prompt"){
  state="prompt";
  throw Error("未确认 poe_api_response.json 读取权限，请重试恢复或重新选择文件。");
 }
 handle=null;
 state="none";
 forgetHandle();
 throw Error("浏览器拒绝了 poe_api_response.json 读取权限，请重新选择文件。");
}
function clear(){
 epoch++;
 handle=null;
 state="none";
 restored=true;
 inFlightRestore=null;
 if(!host.mygo?.call)forgetHandle();
}
host.SquireGear=Object.freeze({resolve,connect,reconnect,clear,status,stamp});
})(globalThis);
