// Read-only companion diagnostics for PoB2 0.28.0. No implicit game switches.
(function(global){
"use strict";
const list=v=>Array.isArray(v)?v:[];
const host="EnduringLegacyReservationPlayer";
function reservation(s) {
 const [d]=list(s.legacy_inputs);
 if(!d||s.legacy_inputs.length!==1||s.residual!==0||d.forced||!d.group)return;
 const rows=list(s.skills).filter(r=>r.skill_id===host);
 if(rows.length!==1)return;
 const r=rows[0];
 if(r.group!==d.group||r.slot!=="Body Armour"||r.percent||r.extra_flat||r.native_flat||r.count)return;
 if(![d.rate,d.item_quality,d.skill_quality,d.count,d.per,d.inc,d.more,r.multiplier,r.efficiency_inc,r.efficiency_more,s.remaining].every(Number.isFinite))return;
 const extra=Math.floor(d.rate*d.item_quality)-Math.floor(d.rate*d.skill_quality);
 if(Math.min(extra,d.count,d.rate,d.per,d.more,r.multiplier,r.efficiency_more)<=0||Math.min(d.inc,r.efficiency_inc)<=-100)return;
 const value=d.per*(Math.floor(r.multiplier*10000+.0001)/10000)*(100+d.inc)/100*d.more;
 const cost=(n,inc)=>Math.round(n*value/(1+(r.efficiency_inc+inc)/100)/r.efficiency_more);
 if(cost(d.count,0)!==r.amount||r.amount<=0)return;
 const group=cost(d.count,extra);
 return {group,delta:extra,remaining:s.remaining+r.amount-group,count:d.count,each:cost(1,extra),id:d.group,native:r.amount};
}
function ledger(x) {
 const s=x.spirit,trial=reservation(s),groups=new Map(list(x.groups).map(g=>[g.group,g]));
 const root=groups.get(trial?.id), charged=new Map(), alternatives=[];
 const rows=list(s.skills).map(r=>{
   const g=groups.get(r.group), flags=[];
   const local=r.group===trial?.id;
   if(local&&r.skill_id!==host)flags.push("旗内额外费用");
   if(!local&&r.skill_id?.includes("Banner")&&list(root?.ids).includes(r.skill_id))flags.push("另有同名旗");
   if(r.skill_id==="SummonBeastPlayer")flags.push("独立野兽");
   if(list(g?.effects).some(e=>e.id===r.skill_id&&e.disabled&&e.spirit>0&&(e.same_actor||e.shared)))flags.push("已禁用仍扣费");
   const ready=g?.enabled&&g.here&&list(g.effects).some(e=>!e.disabled||!e.same_actor);
   if(!ready)flags.push("核对绑定");
   if(ready&&g.id&&!local&&r.amount>0&&r.skill_id!==host) {
     const row=charged.get(r.group)||{group:r.group,name:r.skill,cost:0,flagged:false};
     row.cost+=r.amount;row.flagged||=!!flags.length;charged.set(r.group,row);
   }
   if(r.group===x.main)flags.push("主技能");
   return {...r,flags};
 });
 if(trial?.remaining<0&&root?.here&&root.enabled&&x.selected===x.weapon&&charged.size<=16){
   const choices=[...charged.values()];
   function search(start,left,seq){
     if(left>=0){
       alternatives.push({left,seq,flagged:seq.filter(r=>r.flagged).length});
       return;
     }
     if(seq.length===4)return;
     for(let i=start;i<choices.length;i++)search(i+1,left+choices[i].cost,[...seq,choices[i]]);
   }
   search(0,trial.remaining,[]);
   alternatives.sort((a,b)=>a.seq.length-b.seq.length||b.flagged-a.flagged||a.left-b.left);
 }
 return {rows,trial,alternatives:alternatives.filter(o=>o.seq.length===alternatives[0].seq.length).slice(0,5)};
}
function movement(m) {
 const p=m?.player,s=m?.squire;
 for(const a of [p,s]){
   if(!a||a.override!=null||a.more!==1||a.action!==1||
     ![a.base,a.increased,a.factor].every(Number.isFinite)||
     Math.abs((1+a.base)*(1+a.increased/100)-a.factor)>.000501)return;
 }
 if(p.factor<1||s.factor<=0)return;
 const factor=(1+s.base)*(p.factor+s.increased/100);
 return {owner:Math.round(100*(p.factor-1)),squire:Math.round(100*(factor-1)),factor,native:Math.round(100*(s.factor-1))};
}
const rules=[
 ["weapon_hit_impale_stacks",/^Hits with this Weapon Impale ([1-9]\d?) times$/,"explicit"],
 ["impale_extract_life_recovery",/^Extracting Impales causes you to recover ([1-9]\d?)% of Extracted damage as life over ([1-9]\d?) seconds?$/,"explicit"],
 ["impale_extract_disable_enemy_life_recovery",/^Targets you have Extracted Impale from cannot ever recover life$/,"explicit"],
 ["weapon_ambush_hit_inflict_bleeding",/^Ambushing Hits with this weapon inflict Bleeding$/,"implicit"],
 ["weapon_projectile_attack_chain",/^Projectile Attacks Chain an additional time$/,"implicit"],
 ["weapon_maximum_darkness",/^\+([1-9]\d*) to Maximum Darkness$/,"explicit"],
 ["weapon_bloodmarked_by_komaki",/^Bloodmarked by Komaki$/,"explicit"],
 ["boots_overkill_splash_damage",/^Deal ([1-9]\d?)% of Overkill damage to enemies within (\d+(?:\.\d+)?) metres? of the enemy killed$/,"explicit"]
];
function terms(slot,item){
 const issues=list(item.unparsed), lines=list(item.mods).map(m=>m.kind==="explicit"?m.text:null);
 const marker="Bloodmarked by Komaki";
 const pair=i=>{
   const a=issues[i],b=issues[i+1],j=lines.indexOf(a?.text);
   return a?.kind==="explicit"&&b?.kind==="explicit"&&a.code==="UNPARSED_ITEM_MOD"&&b.code==="PARTIAL_ITEM_MOD"&&
    a.remainder===" Maximum Darkness Bloodmarked by Komaki "&&b.remainder===marker+"  "&&b.text===marker&&
    /^\+[1-9]\d* to Maximum Darkness$/.test(a.text)&&j>=0&&lines[j+1]===marker&&lines.lastIndexOf(a.text)===j&&lines.lastIndexOf(marker)===j+1;
 };
 return issues.map((r,i)=>{
   const text=r.text, unknown={text,slot,recognized:false};
   if(slot!==r.slot||typeof text!=="string"||(r.rolled_text!=null&&r.rolled_text!==text))return unknown;
   for(const [code,re,kind] of rules){
     const match=text.match(re);
     if(!match||kind!==r.kind||!(code.startsWith("boots_")?slot==="Boots":/^Weapon [12]$/.test(slot)))continue;
     if(r.remainder&&r.remainder!==text&&!pair(i)&&!pair(i-1)){
       if(!(slot==="Boots"&&item.corrupted&&lines.at(-1)===text&&lines.indexOf(text)===lines.length-1&&
         r.remainder===" Overkill  to enemies within "+match[2]+" metres of the enemy killed Corrupted "))continue;
     }
     return {slot,text,recognized:true,code,value:Number(match[1]||1),seconds:Number(match[2]||4)};
   }
   return unknown;
 });
}
function missing(req,stats){
 const result={};
 for(const k of ["Str","Dex","Int","Level"])if((req?.[k]||0)>(stats[k]||0))result[k]=req[k]-(stats[k]||0);
 return result;
}
function prepare(x) {
 const a=x.actor;
 if(!a?.ok||!a.links?.squire_after||!a.links.player_after||x.weapon!==x.selected)return;
 const stats={...a.attributes,Level:a.level}, owner=a.owner_attributes;
 const gemProblem=[a.support_requirements,...list(a.gems).filter(g=>g.enabled&&(g.support||g.id==="SquireCompanionPlayer")).map(g=>g.requirements)]
  .some(req=>Object.keys(missing(req,owner)).length);
 const entries=Object.entries(a.gear);
 const parsed=entries.flatMap(([slot,item])=>terms(slot,item));
 const gearProblem=entries.length!==6||entries.some(([,it])=>Object.keys(missing(it.requirements,{...stats,...it.without_item})).length);
 const reason=gearProblem?"装备需求未满足":gemProblem?"玩家属性需求未满足":"";
 const unknown=parsed.filter(t=>!t.recognized);
 const skills=list(a.skills).map(k=>{
   const gem=list(a.gems)[k.source_index-1];
   return {id:k.id,level:k.level,reason:k.reason,attack_hands:list(k.attack_hands),
    shortfall:missing(gem?.requirements,{...stats,Level:a.owner_level}),
    state:gem?.enabled&&gem.id===k.id&&!k.reason?"gear_unverified":"disabled",hit:k.hit};
 });
 return {reason,skills,terms:parsed,unknown,gear:a.gear,gear_status:unknown.length?"partial":"ready",panel:reason?null:{
   squire:a.links.squire_after,player:a.links.player_after,speed:movement(a.links.movement),legacy:a.links.legacy
 }};
}
global.SquireReview=Object.freeze({prepare,ledger,movement,reservation});
})(globalThis);
