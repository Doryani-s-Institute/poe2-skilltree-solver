// PoB2 stores weapon-specialised nodes twice: in nodes and in WeaponSetN.
// Apply only canvas edits. The source can include hidden passives and
// non-planner overrides, item allocations and other tree specs.
(function(host){
"use strict";
const sets=["1","2","3"],attrs=["str","dex","int"];
const csv=s=>(s||"").split(",").filter(Boolean);
function capture(plan){
 const nodes={},choices={};
 for(const id of [...plan.allocated,...plan.ascAllocated])nodes[id]="0";
 for(const k of sets)for(const id of plan.weaponSets[k]||[]){
   nodes[id]=nodes[id]&&nodes[id]!=="0"?nodes[id]+","+k:k;
 }
 for(const id of Object.keys(nodes))if(plan.choices[id])choices[id]=String(plan.choices[id]);
 return {classId:plan.classId,ascId:plan.ascId,nodes,choices};
}
function specOf(doc){
 const tree=doc.querySelector("PathOfBuilding2 > Tree");
 const spec=tree?.querySelectorAll(":scope > Spec")[Number(tree?.getAttribute("activeSpec")||1)-1];
 if(!spec||spec.getAttribute("treeVersion")!=="1_0")throw Error("需要 PoB2 的 1_0 活动天赋树。");
 return spec;
}
function readChoices(spec){
 const result={};
 const override=spec.querySelector("Overrides > AttributeOverride");
 for(const key of attrs)for(const id of csv(override?.getAttribute(key+"Nodes")))result[id]=key;
 // Do not silently replace a non-standard attribute override with the class default.
 for(const el of override?.querySelectorAll("other")||[])result[el.getAttribute("id")]="other";
 for(const el of spec.querySelectorAll("Overrides > VariantOverride"))result[el.getAttribute("nodeId")]=el.getAttribute("effectId");
 return result;
}
function apply(xml,before,after){
 if(before.classId!==after.classId||before.ascId!==after.ascId)throw Error("职业或升华已更换，请重新载入匹配角色。");
 // PoB assigns only one weapon set per node. Refuse overlapping source
 // data instead of silently keeping the first or last membership.
 const seen=new Set();
 for(const mode of Object.values(after.nodes))if(mode.includes(","))throw Error("天赋同时分配给多个武器组，请先修正。");
 const doc=new DOMParser().parseFromString(xml,"application/xml"),spec=specOf(doc);
 if(!spec.hasAttribute("nodes"))throw Error("天赋树缺少完整节点列表。");
 const add=(parent,name)=>parent.appendChild(doc.createElement(name));
 const ids=new Set(csv(spec.getAttribute("nodes"))),ws={};
 for(const k of sets){
   const el=spec.querySelector("WeaponSet"+k);
   ws[k]=new Set([...csv(el?.getAttribute("nodes")),...csv(spec.getAttribute("weaponSet"+k))]);
   for(const id of ws[k]){
     if(seen.has(id))throw Error("角色原档中存在重叠的武器组天赋。");
     seen.add(id);ids.add(id);
   }
 }
 if(JSON.stringify(before)===JSON.stringify(after))return xml;
 const originalOverrides=spec.querySelector("Overrides");
 const ov=originalOverrides||add(spec,"Overrides");
 const originalAttr=ov.querySelector("AttributeOverride");
 const attr=originalAttr||add(ov,"AttributeOverride");
 const lists=Object.fromEntries(attrs.map(k=>[k,new Set(csv(attr.getAttribute(k+"Nodes")))]));
 for(const id of new Set([...Object.keys(before.nodes),...Object.keys(after.nodes)])){
   const old=before.nodes[id],mode=after.nodes[id],choice=after.choices[id];
   if(!/^\d+$/.test(id))throw Error("不支持的天赋编号。");
   if(mode!==old){
     for(const k of sets)ws[k].delete(id);
     if(mode===undefined)ids.delete(id);
     else {ids.add(id);if(mode!=="0")ws[mode].add(id)}
   }
   if(before.choices[id]===choice&&old!==undefined&&mode!==undefined)continue;
   for(const k of attrs)lists[k].delete(id);
   for(const other of attr.querySelectorAll("other"))if(other.getAttribute("id")===id)other.remove();
   for(const v of ov.querySelectorAll("VariantOverride"))if(v.getAttribute("nodeId")===id)v.remove();
   if(!choice)continue;
   if(attrs.includes(choice))lists[choice].add(id);
   else if(/^\d+$/.test(choice)){
     const v=add(ov,"VariantOverride");v.setAttribute("nodeId",id);v.setAttribute("effectId",choice);
   }else throw Error("不支持的天赋选项。");
 }
 spec.setAttribute("nodes",[...ids].join(","));
 for(const k of attrs)attr.setAttribute(k+"Nodes",[...lists[k]].join(","));
 if(!originalAttr && attrs.every(k=>lists[k].size===0))attr.remove();
 if(!originalOverrides&&!ov.children.length)ov.remove();
 for(const k of sets){
   spec.removeAttribute("weaponSet"+k);
   const tag="WeaponSet"+k,el=spec.querySelector(tag);
   if(ws[k].size)(el||add(spec,tag)).setAttribute("nodes",[...ws[k]].join(","));
   else el?.remove();
 }
 // The URL describes the original tree only. Never save this transient XML.
 spec.querySelector("URL")?.remove();
 return new XMLSerializer().serializeToString(doc);
}
host.SquireTree=Object.freeze({capture,apply,readChoices,specOf});
})(globalThis);
