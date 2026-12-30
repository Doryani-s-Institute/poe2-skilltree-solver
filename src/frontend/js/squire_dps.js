(function(root){
"use strict";
// A single Squire has one action budget. Counts describe actions, not seconds.
function combine(rows,weights){
 let used=false,seconds=0,count=0,damage=0;
 const times=rows.map((r,i)=>{
  if(!r.ready||!Number.isFinite(r.dps)||r.dps<0||!Number.isFinite(r.rate)||r.rate<=0)return 0;
  const n=weights===undefined?Number(!used):weights[i];
  if(!Number.isFinite(n)||n<=0)return 0;
  const t=n/r.rate;
  used=true;seconds+=t;count+=n;damage+=r.dps*t;
  return t;
 });
 if(!seconds||![seconds,count,damage].every(Number.isFinite))return {dps:null,rate:null,shares:rows.map(()=>0)};
 return {dps:damage/seconds,rate:count/seconds,shares:times.map(t=>t/seconds)};
}
// Keep sustained PoB rates distinct from time spent performing animations.
// One cycle needs at least both the sum of action times and the longest
// per-skill cooldown budget. This is an estimate, not a scheduling simulation.
function actionRate(r){
 return Number.isFinite(r.action_rate)&&r.action_rate>r.rate?r.action_rate:r.rate;
}
function automatic(rows){
 let longest=0,locked=0,normal=0;
 for(const r of rows){
  if(!r.ready)continue;
  if(actionRate(r)>r.rate){
   longest=Math.max(longest,1/r.rate);
   locked+=1/actionRate(r);
  }else normal+=1/r.rate;
 }
 const repeats=normal?Math.max(1,Math.min(999,Math.ceil((longest-locked)/normal))):1;
 return rows.map(r=>!r.ready?0:actionRate(r)>r.rate?1:repeats);
}
function rotation(rows,counts){
 let spent=0,minimum=0,damage=0,actions=0;
 const times=rows.map((r,i)=>{
  const n=counts[i];
  if(!r.ready||!Number.isFinite(n)||n<=0)return 0;
  const t=n/actionRate(r);
  spent+=t;actions+=n;minimum=Math.max(minimum,n/r.rate);
  damage+=(r.hit_dps||0)*n/r.rate;
  return t;
 });
 const seconds=Math.max(spent,minimum);
 const shares=times.map(t=>spent?t/spent:0);
 if(!seconds)return {shares,seconds:0,dps:null,hit:null,dot:null,rate:null,wait:0};
 // Weighted uptime avoids crediting every skill with permanent ailments.
 const dot=combine(rows.map(r=>({...r,dps:r.dot_dps??0,rate:actionRate(r)})),counts).dps;
 const hit=damage/seconds;
 return {shares,seconds,wait:seconds-spent,rate:actions/seconds,hit,dot,dps:hit+dot};
}
function describe(actor,model){
 const offense=actor.links.skills;
 return model.skills.map((s,i)=>{
  const k=offense[i]||{},source=actor.skills[i];
  let reason="";
  if(k.id!==s.id)reason="技能未匹配";
  else if(k.disabled||s.reason)reason="技能未启用或武器不符";
  else if(s.state==="disabled")reason="附属效果，不单独计入";
  else if(Object.keys(s.shortfall).length)reason="侍从属性不足";
  else if(!s.hit&&!(k.dot_dps>0))reason="非伤害技能";
  else if(!Number.isFinite(k.rate)||k.rate<=0||!Number.isFinite(k.hit_dps)&&!(k.dot_dps>0))reason="缺少持续输出数据";
  // CombinedDPS is average damage for showAverage skills. Use the two
  // explicit per-second outputs consistently for the rotation instead.
  const hit=k.hit_dps??0,dot=k.dot_dps??0;
  if(![hit,dot].every(v=>Number.isFinite(v)&&v>=0))reason="无有效伤害";
  return {...k,id:s.id,key:s.id+"#"+source.source_index,level:s.level,reason,
   ready:!reason,dps:reason?null:hit+dot};
 });
}
root.SquireDPS=Object.freeze({combine,describe,automatic,rotation});
})(globalThis);
