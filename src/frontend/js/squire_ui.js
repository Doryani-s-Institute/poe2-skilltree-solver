(() => {
"use strict";
const el=id=>document.getElementById(id), box=el("sqDialog"), raw=el("sqRaw"), file=el("sqGear"),
 variant=el("sqVariant"), run=el("sqRun"), status=el("sqStatus"),
 pages={panel:el("sqPanel"),spirit:el("sqSpirit"),hits:el("sqHits")};
let control, recent="", loadId=0;
const arr=x=>Array.isArray(x)?x:[], fmt=n=>Number.isFinite(n)?n.toLocaleString("zh-CN",{maximumFractionDigits:3}):"—";
const percent=n=>Number.isFinite(n)?(n>0?"+":"")+fmt(n)+"%":"—";
const names={VipersBitePlayer:"毒蛇噬咬",ViperStrikePlayer:"毒蛇打擊",ShroudPlayer:"暗影斗篷",
 EnduringLegacyReservationPlayer:"傳承堅決",WarBannerReservationPlayer:"戰爭之旗",
 DreadBannerReservationPlayer:"恐懼之旗",DefianceBannerReservationPlayer:"反抗之旗",BlinkReservationPlayer:"閃現",
 MagmaBarrierPlayer:"熔岩屏障",TimeOfNeedPlayer:"緊急時刻",BlasphemyPlayer:"瀆神",
 OverwhelmingPresencePlayer:"壓倒性的存在",HeraldOfBloodPlayer:"鮮血之捷"};
const hand={"Weapon 1":"主手","Weapon 2":"副手",Helmet:"头盔","Body Armour":"胸甲",Boots:"鞋子",Gloves:"手套"};
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const note=(t,c="sq-muted")=>node("p",t,c);
function stats(values){
 const row=node("div",null,"sq-stats");
 for(const [label,val] of values){const cell=node("div");cell.append(node("small",label),node("b",val));row.append(cell)}
 return row;
}
function table(labels,rows){
 const sc=node("div",null,"sq-table"),t=node("table");sc.append(t);
 [labels,...rows].forEach((v,i)=>{const row=t.insertRow();for(const col of v)row.append(node(i?"td":"th",col))});
 return sc;
}
function tab(key){
 for(const [id,page] of Object.entries(pages))page.hidden=key!==id;
 for(const b of box.querySelectorAll("[data-sq]"))b.setAttribute("aria-pressed",String(b.dataset.sq===key));
 box.querySelector(".sq-main").scrollTop=0;
}
function intro(){
 const div=node("div",null,"sq-intro");
 div.append(node("h3","先核对精魂，再看侍从装备"),
  note("载入完整角色即可查看 PoB 扣费、武器组和保留差额。"),
  note("需要侍从面板时，再选择与角色配套的六件装备 JSON 快照。只含天赋的方案没有这些数据。","sq-note"),
  note("可在左侧切换玩家装备，分别比较卸鞋、卸甲和只关三旗的结果。"));
 pages.panel.replaceChildren(div);
 pages.spirit.replaceChildren(note("载入角色后，可查看各组精魂保留和模拟关闭方案。"));
 pages.hits.replaceChildren(note("请先载入角色和侍从装备。独立攻击事件需要明确使用手、物理伤害和目标状态。"));
}
function message(t,error=false){status.textContent=t;status.toggleAttribute("data-error",error)}
function reset(){
 ++loadId; control?.abort();control=null;run.textContent="计算面板";run.disabled=false;
 intro();message("");tab("panel");
}
function showSpirit(x){
 const p=pages.spirit,s=x.spirit,{rows,trial,alternatives}=SquireReview.ledger(x);
 const tag=g=>"#"+g+(g===x.main?" · 主":"");
 p.replaceChildren(stats([["精魂总量",fmt(s.available)],["原生保留",fmt(s.reserved)],["原生剩余",fmt(s.remaining)],["试算剩余",fmt(trial?.remaining)]]));
 if(x.selected!==x.weapon)p.append(note("选择武器组 "+x.selected+"，实际计算组 "+x.weapon+"。请先核对主技能的武器绑定。","sq-warn"));
 if(trial)p.append(note("傳承堅決（殞落之形赋予）整组 "+trial.native+" → "+trial.group+"，共 "+trial.count+" 旗，单旗显示约 "+trial.each+"。按额外 "+trial.delta+"% 保留效率试算，品质继承未确认。","sq-note"));
 else p.append(note("当前没有可安全复算的胸甲旗帜保留，使用原生读数。"));
 p.append(table(["技能组","技能与来源","扣费","核对项"],rows.map(r=>[tag(r.group),(names[r.skill_id]||r.skill)+(r.source?" · "+r.source.replace(/^Item:\d+:/,""):""),fmt(r.amount),r.flags.join("、")||"—"])));
 if(alternatives.length){
   p.append(node("h3","模拟关闭技能组"),note("下列组合只比较精魂预算，不代表实际开关。包含主技能时，先在 PoB 改选其他主技能再关闭。"),
    table(["假设关闭","预计剩余"],alternatives.map(a=>[a.seq.map(v=>tag(v.group)+" "+(names[x.groups[v.group-1]?.id]||v.name)).join(" ＋ "),fmt(a.left)])));
 }else if((trial?.remaining??s.remaining)<0)p.append(note("仍有精魂缺口，请核对武器组、额外固定保留和实际开关。","sq-warn"));
 p.append(note("只统计当前 PoB 主计算扣费。组号以计算内核为准，不能据此断定游戏内已开启。"));
}
function showPanel(x,m){
 const p=pages.panel,a=x.actor;
 p.replaceChildren();
 if(!m?.panel){
  p.append(note(m?.reason||a?.error||a?.links?.error||(!x.index?"当前武器组未确认唯一启用的召喚侍從。":"需匹配的六件装备快照，暂不显示空装面板。"),"sq-note"));
  pages.hits.replaceChildren(note("缺少可核对的侍从面板，暂不计算战斗事件。"));
  return false;
 }
 const {speed,squire:s,player:o,legacy}=m.panel;
 p.append(stats([["侍从移速试算",percent(speed?.squire)],["玩家移速",percent(speed?.owner)],["侍从护甲",fmt(s.Armour)],["侍从闪避",fmt(s.Evasion)]]));
 p.append(note("侍从等级 "+a.level+"　·　力量 "+a.attributes.Str+"　敏捷 "+a.attributes.Dex+"　智慧 "+a.attributes.Int+
   "　·　常驻旗帜 "+Object.keys(legacy||{}).length+" 面"));
 if(speed){
  const info=a.links.movement;
  p.append(note("侍从原生 "+percent(speed.native)+"。试算用玩家最终倍率 "+info.player.factor+" 加侍从自身 "+info.squire.increased+"% 增加量，再乘装备基础倍率 "+fmt(1+info.squire.base)+"。模型仅经单角色站立面板核对。","sq-note"));
 }else p.append(note("有未支持的移速乘区或覆盖值，暂不估算。","sq-note"));
 p.append(table(["面板","侍从","玩家"],[["生命","Life"],["能量护盾","EnergyShield"],["每秒生命回复","LifeRegenRecovery"],["符文保护","Ward"],["火焰抗性","FireResist"],["冰冷抗性","ColdResist"],["闪电抗性","LightningResist"],["混沌抗性","ChaosResist"]].map(([t,k])=>[t,fmt(s[k]),fmt(o[k])])));
 const detail=node("details");detail.append(node("summary","查看六件装备与词缀"),table(["部位","装备","词缀"],Object.keys(hand).map(slot=>[hand[slot],a.gear[slot]?.name||a.gear[slot]?.base,arr(a.gear[slot]?.mods).map(r=>r.text).join(" · ")])));p.append(detail);
 p.append(note("按双方在增益范围内试算。旗帜等级与移速为独立模型，未建模的击杀、黑暗和血印效果不计入战斗。"));
 return true;
}
function showHits(m){
 const p=pages.hits,skills=m.skills.filter(s=>s.hit&&!s.reason&&arr(s.attack_hands).length&&!Object.keys(s.shortfall).length&&s.state!=="disabled");
 p.replaceChildren();
 if(!skills.length||!m.terms.some(t=>["weapon_hit_impale_stacks","weapon_ambush_hit_inflict_bleeding"].includes(t.code))){
   p.append(note("未找到可用的独立武器命中和对应穿刺或伏击流血词缀。","sq-note"));return;
 }
 const events=[],form=node("div",null,"sq-fields"),checks=node("div",null,"sq-choices"),buttons=node("div",null,"sq-choices"),out=node("div",null,"sq-grid");
 function field(t,id,elem){const lab=node("label",t);elem.id=id;lab.append(elem);form.append(lab);return elem}
 const skill=field("技能","sqSkill",node("select")),weapon=field("使用手","sqHand",node("select")),damage=field("减免前物理","sqDamage",node("input"));
 damage.type="number";damage.min="0";damage.placeholder="不含拔出";
 skills.forEach(s=>skill.add(new Option(names[s.id]||s.id,s.id)));
 skill.onchange=()=>{weapon.replaceChildren();skills[skill.selectedIndex].attack_hands.forEach(w=>weapon.add(new Option(hand[w],w)))};skill.onchange();
 const flags={};
 for(const [k,label] of [["hit","命中"],["ambushing","伏击破隐"],["poisoned","已中毒"],["moving","目标移动"],["aggravated","新流血加剧"]]){
  const l=node("label"),input=node("input");input.type="checkbox";input.id="sq-"+k;input.checked=k==="hit";flags[k]=input;l.append(input,label);checks.append(l);
 }
 const add=node("button","添加独立攻击","ctrl-btn primary-gold"),undo=node("button","撤销上一步","ctrl-btn"),clear=node("button","清空序列","ctrl-btn"),err=note("","sq-warn");
 add.id="sqAdd";undo.id="sqUndo";buttons.append(add,undo,clear);
 function render(steps){
   err.textContent="";out.replaceChildren();undo.disabled=clear.disabled=!events.length;
   if(!steps.length)return;
   const last=steps.at(-1);
   out.append(stats([["当前层数",last.after],["本击拔出",fmt(last.extracted)],["最强流血 / 秒",fmt(last.strongest_active_bleed_per_second)]]),
    table(["手 / 物理","层数","每层储存","拔出","毒爆","总回复","新增流血 / 秒"],steps.map((s,i)=>[hand[s.hand]+" "+fmt(events[i].physical),s.before+" → "+s.after,fmt(s.stored_each),fmt(s.extracted),fmt(s.explosion),fmt(s.recovery_total),fmt(s.bleed_per_second)])),
    note("本击减免前物理 "+fmt(last.physical_before_mitigation)+"，拔出计入流血基数时本击流血为 "+fmt(last.bleed_with_extracted_basis_per_second)+"/秒（待确认）。敌人禁回"+(last.enemy_recovery_blocked?"已触发":"未触发")+"。"));
 }
 add.onclick=()=>{
  try{
   if(!damage.value.trim()||!Number.isFinite(damage.valueAsNumber)||damage.valueAsNumber<0)throw Error("请填写非负的减免前物理伤害。");
   const event={skill:skill.value,hand:weapon.value,physical:damage.valueAsNumber,separate_hit:true,other_can_impale:false};
   for(const [k,v] of Object.entries(flags))event[k]=v.checked;
   const result=SquireCombat.resolve(m,events.concat(event));events.push(event);render(result.steps);
   flags.ambushing.checked=false;
  }catch(e){err.textContent=e.message}
 };
 undo.onclick=()=>{events.pop();render(events.length?SquireCombat.resolve(m,events).steps:[])};
 clear.onclick=()=>{events.length=0;render([])};render([]);
 p.append(note("只添加同一非玩家目标上的独立攻击。不要把双手同击拆开。假设没有其他穿刺来源，事件间效果不过期。","sq-note"),form,checks,buttons,err,out,
   note("按武器词缀和输入的目标状态逐击试算。流血基准 8 秒，仅取最强一份。移动或加剧最多翻倍。未模拟 AI、实际减伤或总 DPS。"));
}
async function calculate(){
 if(control){reset();message("已取消。");return}
 if(!raw.value.trim()){message("请先选择 XML 或粘贴完整角色码。",true);raw.focus();return}
 if(!window.PoB2Core?.squire){message("当前版本缺少侍从内核，请使用配套的完整离线网页。",true);return}
 reset();const id=loadId;control=new AbortController();const signal=control.signal;
 run.textContent="取消计算";
 const timer=setTimeout(()=>{if(id===loadId)control?.abort()},120000);
 try{
  const f=file.files[0];
  if(f?.size>4*1024*1024)throw Error("装备文件超过 4 MB。");
  let gear;
  if(f){try{gear=JSON.parse(await f.text());if(!gear)throw Error()}catch{throw Error("请检查装备 JSON。")}}
  if(signal.aborted||id!==loadId)return;
  const x=await PoB2Core.squire(raw.value,gear,t=>{if(id===loadId)message(t)},signal,variant.value);
  if(id!==loadId)return;
  const m=SquireReview.prepare(x);
  showSpirit(x);
  if(showPanel(x,m)){showHits(m);tab("panel")}else tab("spirit");
  message("等级 "+x.level+"　·　武器组 "+x.weapon+"　·　"+variant.selectedOptions[0].textContent+(m?.panel?"":"。仅有精魂结果，详见侍从面板。"));
  if(matchMedia("(max-width:740px)").matches)box.querySelector(".sq-main").scrollIntoView({block:"start"});
 }catch(e){if(id===loadId){intro();message(signal.aborted?"计算超时，请检查输入后重试。":String(e.message).slice(0,230),true)}}
 finally{clearTimeout(timer);if(id===loadId){control=null;run.textContent="计算面板"}}
}
box.querySelectorAll("[data-sq]").forEach(b=>b.onclick=()=>tab(b.dataset.sq));
el("btnSquire").onclick=()=>{
 const now=window.squireImportedBuild?.()||"";
 el("sqRecent").disabled=!now;
 if(recent!==now){raw.value=now;recent=now;file.value="";el("sqRoleName").textContent=now?"当前导入角色":"未选文件";el("sqGearName").textContent="可选";reset()}
 box.showModal();
};
el("sqRecent").onclick=()=>{raw.value=recent;el("sqRoleName").textContent="当前导入角色";reset()};
el("sqXML").onchange=async function(){
 const f=this.files[0];if(!f)return;reset();const id=loadId;raw.value="";this.value="";
 try{if(f.size>10000000)throw Error("角色文件过大。");const text=await f.text();if(id===loadId){raw.value=text;el("sqRoleName").textContent=f.name}}
 catch(e){if(id===loadId)message(e.message,true)}
};
raw.oninput=()=>{reset();el("sqRoleName").textContent="手动输入"};
file.onchange=()=>{reset();el("sqGearName").textContent=file.files[0]?.name||"可选"};
el("sqRemove").onclick=()=>{file.value="";file.onchange()};
variant.onchange=reset;run.onclick=calculate;
el("sqClear").onclick=()=>{raw.value="";file.value="";variant.value="as-is";file.onchange();el("sqRoleName").textContent="未选文件"};
el("sqClose").onclick=()=>box.close();
box.onclose=()=>{if(control)reset()};
box.addEventListener("keydown",e=>e.stopPropagation());
intro();
})();
