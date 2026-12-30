// One equipment source per binding. A new import or manual refresh re-reads
// the PoB cache. A passive edit must never swap equipment under the user.
(function(host){
"use strict";
let handle;
const slots=["Weapon 1","Weapon 2","Helmet","Body Armour","Gloves","Boots"];
const fail="请在 PoB2 导入该角色的装备与技能，更新 poe_api_response.json 后重新计算。";
const attr=(node,key)=>node?.getAttribute(key)||"";
const digest=async (text,algo)=>Array.from(new Uint8Array(await crypto.subtle.digest(algo,new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("");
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
 const doc=new DOMParser().parseFromString(xml,"application/xml");
 if(!doc.querySelector('Gem[skillId="SquireCompanionPlayer"]')||!doc.querySelector("Items"))return {};
 const level=Number(attr(doc.querySelector("Build"),"level"));
 if(!manual){
  const builtIn=embedded(doc,level);
  if(builtIn)return builtIn;
 }
 try{
  const id=identity(doc);
  let found;
  if(manual)found=await fromResponse(manual,id,"手动文件");
  else if(handle){
   const file=await handle.getFile();
   if(file.size>4*1024*1024)throw Error(fail);
   found=await fromResponse(JSON.parse(await file.text()),id,new Date(file.lastModified).toLocaleString("zh-CN"));
  }else if(host.mygo?.call){
   found=JSON.parse(await host.mygo.call("AppService.SquireEquipment",JSON.stringify(id)));
  }else return {note:"浏览器需要你先点「关联 PoB2 缓存」，选择 poe_api_response.json。本页后续导入会自动匹配。"};
  if(!Number.isInteger(found.level)||found.level<1||found.level>100||found.squire?.length!==6)throw Error(fail);
  const seen=new Set(),parts=new Set();
  for(const it of found.squire){
   if(!it?.id||seen.has(it.id)||parts.has(it.inventoryId)||!/^MercenaryCompanion(Weapon|Offhand|Helm|BodyArmour|Gloves|Boots)$/.test(it.inventoryId)||
      !it.baseType||!Number.isInteger(it.frameType)||it.identified===false)throw Error(fail);
   seen.add(it.id);parts.add(it.inventoryId);
  }
  const gear={schema:"pob-bridge.squire.v1",level,squire:found.squire,
    xml_sha256:await digest(xml.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n"),"SHA-256")};
  const changed=level!==found.level?" · 缓存为 "+found.level+" 级，沿用缓存装备按 "+level+" 级试算，请核对是否换装。":"";
  return {gear,note:"已匹配 PoB2 缓存 · "+found.date+" · 玩家装备匹配 "+found.matched+" 件"+changed};
 }catch(e){
  if(manual)throw e;
  return {note:"未能匹配本机侍从装备。"+fail};
 }
}
function resolve(xml,manual,session){
 if(!session)return load(xml,manual);
 return session.result||=load(xml,manual);
}
async function connect(){
 const [next]=await host.showOpenFilePicker({multiple:false,types:[{description:"PoB2 角色缓存",accept:{"application/json":[".json"]}}]});
 if(next.name!=="poe_api_response.json")throw Error("请选择 PoB2 目录里的 poe_api_response.json。");
 handle=next;
}
host.SquireGear=Object.freeze({resolve,connect,clear(){handle=null}});
})(globalThis);
