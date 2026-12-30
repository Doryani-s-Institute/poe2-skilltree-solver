(() => {
"use strict";
const el=id=>document.getElementById(id), box=el("sqDialog"), raw=el("sqRaw"), file=el("sqGear"),
 variant=el("sqVariant"), run=el("sqRun"), status=el("sqStatus"),
 pages={panel:el("sqPanel"),damage:el("sqDamagePanel"),spirit:el("sqSpirit"),hits:el("sqHits")};
let control, recent="", loadId=0;
let pending, watched, polling=false;
const sources=el("sqSources"),connect=el("sqConnect"),reconnect=el("sqReconnect");
function sourceControls(){
 const manual=file.files[0], state=SquireGear.status();
 const browser=!window.mygo?.call && !!window.showOpenFilePicker;
 connect.hidden=!browser;
 connect.textContent=state==="none"?"关联 PoB2 缓存":"重新选择缓存";
 reconnect.hidden=!browser||state!=="prompt";
 el("sqRemember").hidden=!browser;
 el("sqRemove").hidden=!manual&&state==="none";
 el("sqRemove").textContent=manual?"移除快照":"取消关联";
 el("sqGearName").textContent=manual?.name||(state==="prompt"?"待授权":state==="ready"?"PoB2 缓存":"自动匹配");
}
function schedule(){
 clearTimeout(pending);
 if(!raw.value.trim())return;
 message("正在准备匹配侍从装备…");
 pending=setTimeout(()=>{if(box.open)calculate()},350);
}
function refresh(){
 if(binding)restart();
 else {reset();schedule()}
}
async function stamp(){
 try{return window.mygo?.call ? await window.mygo.call("AppService.SquireCacheStamp") : await SquireGear.stamp()}
 catch{return null}
}
async function checkUpdate(){
 const current=watched;
 if(!current||polling||!box.open||document.hidden||control||run.disabled||link.disabled)return;
 polling=true;
 try{
  const next=await stamp();
  if(next==null||current!==watched||!box.open||run.disabled||link.disabled)return;
  if(next!==current.stamp)refresh();
 }finally{polling=false}
}
let pollTimer;
box.addEventListener("close",()=>clearInterval(pollTimer));
window.addEventListener("focus",checkUpdate);
const arr=x=>Array.isArray(x)?x:[], fmt=n=>Number.isFinite(n)?(n===0?0:n).toLocaleString("zh-CN",{maximumFractionDigits:3}):"—";
const percent=n=>Number.isFinite(n)?(n>0?"+":"")+fmt(n)+"%":"—";
const names={VipersBitePlayer:"毒蛇噬咬",ViperStrikePlayer:"毒蛇打击",
 ShadowExtractionPlayer:"潜影撤离",ShadowAssaultPlayer:"潜影突袭",AncestralCryPlayer:"先祖战吼",
 ShadowExtractionBackstabPlayer:"潜影撤离 · 背刺",ShadowAssaultShadeStabPlayer:"潜影突袭 · 影刺",ShroudPlayer:"暗影斗篷",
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
let counts=new Map(),rotationSource="";
function showDamage(x,m){
 const p=pages.damage;
 p.replaceChildren();
 if(!m?.panel){
  p.append(note(pages.panel.querySelector(".sq-note")?.textContent||"请先载入带侍从的角色。","sq-note"));
  return;
 }
 const rows=SquireDPS.describe(x.actor,m);
 if(!rows.length){p.append(note("召唤侍从组中没有可计算的技能。","sq-note"));return}
 const name=r=>names[r.id]||r.name||r.id;
 const summary=node("div"),controls=node("div",null,"sq-choices"),hint=note("","sq-note");
 const inputs=[],totals=[],shares=[];
 const overview=node("button",null,"sq-overview");
 overview.type="button";overview.onclick=()=>tab("damage");
 pages.panel.querySelector(".sq-player").after(overview);
 const list=table(["技能","平均伤害","次数 / 秒","命中 DPS","持续 DPS","单技能 DPS","循环次数","时间占比"],[]);
 const t=list.querySelector("table");
 function refresh(){
  const weights=inputs.map(v=>v.valueAsNumber);
  const result=SquireDPS.rotation(rows,weights);
  const label="侍从总 DPS（估算）  "+fmt(result.dps)+(m.unknown.length?" · 词缀不全":"");
  const active=rows.filter((r,i)=>result.shares[i]>0);
  const title=active.length===1?"单技能 · "+name(active[0]):active.length?(counts.size?"自定义循环":"自动循环"):"请为至少一招填写次数";
  summary.replaceChildren(stats([["侍从总 DPS（估算）",fmt(result.dps)],["命中 DPS",fmt(result.hit)],["持续 DPS",fmt(result.dot)],["每秒动作",fmt(result.rate)]]));
  overview.replaceChildren(node("b",label),node("span",title+"　查看侍从伤害 ›"));
  const dockLine=el("sqDockDamage");
  if(dockLine)dockLine.textContent=label;
  rows.forEach((r,i)=>{
   shares[i].textContent=r.ready?fmt(result.shares[i]*100)+"%":"—";
   totals[i].classList.toggle("sq-used",result.shares[i]>0);
  });
  hint.textContent=title+(result.seconds?" · 每轮 "+fmt(result.seconds)+" 秒，等待 "+fmt(result.wait)+" 秒。":"。")+
   (!counts.size?"普通技能等次数轮用，冷却技能每轮一次。":"修改次数可调整循环，填 0 排除该招。");
 }
 function preset(i){
  counts.clear();
  rows.forEach((r,j)=>{
   const value=Number(r.ready&&(i===-1||i===j));
   counts.set(r.key,value);inputs[j].value=value;
  });
  refresh();
 }
 const more=[];
 const defaults=SquireDPS.automatic(rows);
 rows.forEach((r,i)=>{
  const tr=t.insertRow(),field=node("input");
  const cell=text=>{const c=tr.insertCell();c.textContent=text;return c};
  const title=name(r)+" · "+r.level+" 级";
  cell(title).append(node("small",r.reason||(r.attack?"攻击":r.spell?"施法":"动作")+(r.cooldown>0?" · 冷却 "+fmt(r.cooldown)+" 秒":"" )));
  for(const value of [r.average_damage,r.rate,r.hit_dps,r.dot_dps,r.dps])cell(r.ready?fmt(value):"—");
  field.type="number";field.min="0";field.max="999";field.step="1";field.disabled=!r.ready;
  field.setAttribute("aria-label",title+"循环次数");
  field.onchange=()=>{if(!field.value)field.value=0};
  field.value=r.ready?(counts.get(r.key)??(counts.size?0:defaults[i])):0;
  field.oninput=()=>{
   const n=Math.max(0,Math.min(999,Math.floor(field.valueAsNumber||0)));
   if(field.value!=="")field.value=n;
   rows.forEach((row,j)=>counts.set(row.key,inputs[j].valueAsNumber||0));
   refresh();
  };
  inputs.push(field);cell("").append(field);shares.push(cell(""));totals.push(tr);
  if(r.ready){
   const only=node("button","只用"+name(r),"ctrl-btn");
   only.onclick=()=>preset(i);controls.append(only);
   const pct=n=>Number.isFinite(n)?fmt(n)+"%":"—";
   more.push([name(r),pct(r.hit_chance),pct(r.crit),fmt(r.hands?.MainHand?.average),fmt(r.hands?.OffHand?.average),fmt(r.action_rate??r.rate),fmt(r.hit_rate??r.rate)]);
  }
 });
 const auto=node("button","自动循环","ctrl-btn primary-gold");
 auto.onclick=()=>{counts.clear();inputs.forEach((v,i)=>v.value=defaults[i]);refresh()};
 controls.prepend(auto);
 const equal=node("button","各用一次","ctrl-btn");equal.onclick=()=>preset(-1);controls.append(equal);
 const details=node("details");
 details.append(node("summary","攻速、命中率、暴击与双手平均伤害"),table(["技能","命中率","暴击率","主手","副手","攻速 / 施速","命中频率"],more));
 if(x.equipmentWarning)p.append(note(x.equipmentWarning,"sq-warn"));
 p.append(summary,list,controls,hint,details,
  note("按双方在增益范围内估算。次数 / 秒已计入冷却，平均伤害已计入命中率，单技能 DPS 包含内核计算的命中与持续伤害。循环允许穿插冷却，持续伤害按动作时间加权。未模拟侍从 AI、跨技能异常叠层和额外穿刺拔出。"),
  note(x.equipmentNote||"使用手动载入的侍从装备。"));
 refresh();
 return overview.querySelector("b").textContent;
}
function intro(){
 const div=node("div",null,"sq-intro");
 div.append(node("h3","粘贴角色码，自动计算侍从伤害"),
  note("优先使用角色码内绑定的侍从装备，其次匹配本机 PoB2 缓存。"),
  note(window.mygo?.call?"换装后，在 PoB2 重新导入装备与技能。此窗口打开时会自动检查更新。":
    window.showOpenFilePicker?"首次使用本机缓存，请在「侍从装备」中关联 poe_api_response.json。已授权时会自动读取。":"浏览器无法自动关联本地文件，可在「侍从装备」中选择配套 JSON。","sq-note"),
  note("可在左侧切换玩家装备，分别比较卸鞋、卸甲和只关三旗的结果。"));
 pages.panel.replaceChildren(div);
 pages.damage.replaceChildren(note("导入完整角色后查看侍从各技能伤害与循环。"));
 pages.spirit.replaceChildren(note("载入角色后，可查看各组精魂保留和模拟关闭方案。"));
 pages.hits.replaceChildren(note("请先载入角色和侍从装备。独立攻击事件需要明确使用手、物理伤害和目标状态。"));
}
function message(t,error=false){status.textContent=t;status.toggleAttribute("data-error",error)}
function reset(){
 clearTimeout(pending);watched=null;
 ++loadId; control?.abort();control=null;run.textContent="重新计算";run.disabled=false;
 intro();message("");tab("panel");
}
function playerMetrics(x){
 const section=node("div",null,"sq-player"),player=x?.player;
 const group=Number.isFinite(x?.main)?"#"+x.main:"—";
 section.append(stats([["玩家主技能 DPS",fmt(player?.dps)],["玩家 EHP",fmt(player?.ehp)]]),
  note("PoB2 主技能组 "+group+"，按当前玩家装备方案计算。侍从装备与双向增益试算单列。"));
 return section;
}
function showSpirit(x){
 const p=pages.spirit,s=x.spirit,{rows,trial,alternatives}=SquireReview.ledger(x);
 const tag=g=>"#"+g+(g===x.main?" · 主":"");
 p.replaceChildren(stats([["精魂总量",fmt(s.available)],["原生保留",fmt(s.reserved)],["原生剩余",fmt(s.remaining)],["试算剩余",fmt(trial?.remaining)]]));
 p.prepend(playerMetrics(x));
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
 p.append(playerMetrics(x));
 if(x.equipmentNote&&m?.panel)p.append(note(x.equipmentNote,"sq-note"));
 if(!m?.panel){
  p.append(note(m?.reason||a?.error||a?.links?.error||(!x.index?"当前武器组未确认唯一启用的召喚侍從。":x.weapon!==x.selected?"主技能与当前武器组不一致。":x.equipmentNote||"未匹配到侍从装备，请核对 PoB2 缓存。"),"sq-note"));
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
   note("按武器词缀和输入的目标状态逐击试算。流血基准 8 秒，仅取最强一份。移动或加剧最多翻倍。该序列独立试算，不计入侍从总 DPS。"));
}
// Bind only a full, explicitly imported role to this canvas, never a saved
// tree of the same name. The dock survives closing the modal.
const dock=el("sqDock"),link=el("sqLink"),stop=el("sqStop");
let binding=null;
function liveStatus(text,error=false){
 dock.replaceChildren(node("b","角色联动"),node("span",text));
 dock.dataset.state=error?"error":"busy";
}
function details(x){
 const m=SquireReview.prepare(x);
 showSpirit(x);
 const ok=showPanel(x,m);
 if(rotationSource!==raw.value){counts.clear();rotationSource=raw.value}
 const label=showDamage(x,m);
 sourceControls();
 if(!file.files.length && x.equipmentStamp!==undefined && (window.mygo?.call||SquireGear.status()==="ready")){
  watched={stamp:x.equipmentStamp};
 }else watched=null;
 sources.open=!!((x.index||x.equipmentStamp!==undefined)&&!m?.panel);
 if(ok&&m.unknown.length){
  const warning="以下词缀未完整识别，面板仅供估算，穿刺与流血试算已暂停。"+m.unknown.map(t=>(hand[t.slot]||t.slot)+" · "+t.text).join("、");
  for(const page of [pages.panel,pages.damage])page.prepend(note(warning,"sq-warn"));
  pages.hits.replaceChildren(note(warning,"sq-note"));
 }else if(ok)showHits(m);
 const owner=m?.panel?.player||x.player;
 pages.panel.prepend(note("玩家　力量 "+fmt(x.player?.Str)+"　敏捷 "+fmt(x.player?.Dex)+"　智慧 "+fmt(x.player?.Int)+"　魔力 "+fmt(x.player?.Mana)));
 if(!ok)pages.panel.append(table(["玩家","面板"],[["生命",owner?.Life],["能量护盾",owner?.EnergyShield],["护甲",owner?.Armour],["闪避",owner?.Evasion],["火焰抗性",owner?.FireResist],["冰冷抗性",owner?.ColdResist],["闪电抗性",owner?.LightningResist],["混沌抗性",owner?.ChaosResist]].map(([label,n])=>[label,fmt(n)])));
 return {...m,label};
}
function detach(){
 el("sqRecent").disabled=!recent;
 if(binding){
   binding.scheduler.dispose();
   binding.lifetime.abort();
   binding.cache.clear();
   binding.session.close();
   binding=null;
 }
 dock.hidden=true;stop.hidden=true;link.hidden=false;run.disabled=false;
 link.textContent="联动画布";
 run.textContent="重新计算";
}
function unbind(){
 counts.clear();rotationSource="";
 detach();recent="";file.value="";raw.value="";variant.value="as-is";
 el("sqRoleName").textContent="未选文件";el("sqGearName").textContent="自动匹配";
 reset();
}
function change(plan,immediate=false){
 if(!binding)return;
 const current=SquireTree.capture(plan);
 const key=JSON.stringify(current);
 if(binding.key===key&&!immediate)return;
 binding.key=key;
 const cached=binding.cache.get(current);
 binding.scheduler.update(key,{current,cached},immediate||cached!==undefined);
}
function supported(){
 return typeof window.PoB2Core?.squireSession==="function" && typeof window.PoB2Core.squire==="function";
}
function startLive(initial,plan){
 detach();reset();
 if(!supported()){message("当前版本缺少联动内核，请更新完整网页。",true);return}
 const source=raw.value,mode=variant.value,f=file.files[0];
 el("sqRecent").disabled=true;
 const session=PoB2Core.squireSession(),equipment={};
 // A binding fixes the original XML, item snapshot, variant and engine.
 const cache=SquireCache.create(6),lifetime=new AbortController();
 let tail=Promise.resolve();
 async function calculateTree(current){
   if(f?.size>4*1024*1024)throw Error("装备文件超过 4 MB。");
   let gear=null;
   if(f){try{gear=JSON.parse(await f.text())}catch{throw Error("请检查装备 JSON。")}}
   if(f&&!gear)throw Error("请检查装备 JSON。");
   lifetime.signal.throwIfAborted();
   const timeout=AbortSignal.timeout(150000);
   try{
    return await PoB2Core.squire(source,gear,null,AbortSignal.any([lifetime.signal,timeout]),mode,{initial,current,session,equipment});
   }catch(e){if(timeout.aborted)throw Error("联动计算超时，请重试。");throw e}
  }
 const scheduler=SquireLive.create({
  delay:32,
  async run({current,cached},signal){
   if(cached!==undefined)return cached;
   // Finish the in-flight request on its own VM. Never restart the expensive
   // engine on every click. Superseded queued edits do not enter the worker.
   const task=tail.then(async()=>{
    signal.throwIfAborted();
    lifetime.signal.throwIfAborted();
    const completed=cache.get(current);
    if(completed!==undefined)return completed;
    const value=await calculateTree(current);
    if(value?.ok && (!value.actor || (value.actor.ok && !value.actor.links?.error))){
     cache.put(current,value);
    }
    return value;
   });
   tail=task.catch(()=>{});
   return task;
  },
  notify({state,value:x,error}){
   if(state==="idle")return;
   run.textContent="重算中…";run.disabled=true;
   if(state==="pending"||state==="running"){
    const msg=state==="pending"?"天赋已变更，等待重算…":"正在重算当前天赋…";
    for(const page of Object.values(pages))page.replaceChildren(note(msg));
    liveStatus(msg);message(msg);return;
   }
   run.textContent="重新计算";run.disabled=false;
   if(state==="error"){
    session.close();
    const reason=String(error?.message||"联动计算失败").slice(0,210);
    for(const page of Object.values(pages))page.replaceChildren(note(reason,"sq-warn"));
    liveStatus("重算失败，点击查看",true);message(reason,true);return;
   }
   const m=details(x),o=m?.panel?.player||x.player,s=m?.panel?.squire;
   const trial=SquireReview.ledger(x).trial;
   dock.replaceChildren(node("b","角色联动 · "+variant.selectedOptions[0].textContent),
    node("span","玩家主技能 DPS "+fmt(x.player?.dps)+"　EHP "+fmt(x.player?.ehp)),
    node("span","玩家　生命 "+fmt(o?.Life)+"　力量 "+fmt(x.player?.Str)),
    node("span","护盾 "+fmt(o?.EnergyShield)+"　精魂"+(trial?"试算 ":" ")+fmt(trial?.remaining??x.spirit?.remaining)),
    node("span",s?"侍从　力量 "+fmt(x.actor?.attributes?.Str)+"　护甲 "+fmt(s.Armour):"侍从面板不可用 · 点击查看"));
   if(m.label){const line=node("b",m.label);line.id="sqDockDamage";dock.append(line)}
   dock.dataset.state="ready";
   message("已同步画布　·　等级 "+x.level+"　·　角色武器组 "+x.weapon+"　·　"+variant.selectedOptions[0].textContent);
  }
 });
 binding={scheduler,session,initial,cache,lifetime};
 dock.hidden=false;stop.hidden=false;link.hidden=true;
 change(plan,true);
}
function attach(text,plan){
 if(!text)return;
 recent=raw.value=text;
 el("sqRoleName").textContent="当前导入角色";
 const initial=SquireTree.capture(plan);
 startLive(initial,plan);
}
function restart(){
 if(binding)startLive(binding.initial,window.squireCanvas.plan());
}
window.squirePanels={unbind,attach,change};
dock.onclick=()=>el("btnSquire").click();
stop.onclick=()=>{detach();reset();el("sqRecent").disabled=!recent;message("已停止联动。")};
link.onclick=async()=>{
 if(!supported()){message("当前版本缺少联动内核，请更新完整网页。",true);return}
 const source=raw.value;
 if(source.length>10000000||/<!DOCTYPE|<!ENTITY/.test(source)){message("不支持此角色输入。",true);return}
 if(!source.trim()){message("请先载入完整 PoB2 角色。",true);return}
 clearTimeout(pending);
 const token=++loadId;
 control?.abort();control=null;run.textContent="重新计算";
 link.disabled=true;
 try{
   if(source===recent&&window.squireCanvas.initial()){
     startLive(window.squireCanvas.initial(),window.squireCanvas.plan());
   }else{
     const pob=await Poe2PoBCodec.decodePoBInBrowser(source);
     if(token!==loadId||!box.open)return;
     if(pob.treeVersion!=="1_0")throw Error("需要 1_0 天赋树。");
     if(!pob.fullCharacter)throw Error("需要含技能的完整 PoB2 角色。");
     window.squireCanvas.load(pob,source);
   }
 }catch(e){if(token===loadId)message(e.message,true)}
 finally{link.disabled=false}
};
window.addEventListener("pagehide",()=>{if(binding)binding.session.close()});

async function calculate(){
 if(binding){restart();return}
 if(control){reset();message("已取消。");return}
 if(!raw.value.trim()){message("请先选择 XML 或粘贴完整角色码。",true);raw.focus();return}
 if(!window.PoB2Core?.squire){message("当前版本缺少侍从内核，请使用配套的完整离线网页。",true);return}
 reset();const id=loadId;control=new AbortController();const signal=control.signal;
 run.textContent="取消计算";
 pages.panel.replaceChildren(note("正在匹配装备并计算伤害，首次加载可能需要一些时间。","sq-note"));
 const timer=setTimeout(()=>{if(id===loadId)control?.abort()},120000);
 try{
  const f=file.files[0];
  if(f?.size>4*1024*1024)throw Error("装备文件超过 4 MB。");
  let gear;
  if(f){try{gear=JSON.parse(await f.text());if(!gear)throw Error()}catch{throw Error("请检查装备 JSON。")}}
  if(signal.aborted||id!==loadId)return;
  const x=await PoB2Core.squire(raw.value,gear,t=>{if(id===loadId)message(t)},signal,variant.value);
  if(id!==loadId)return;
  const m=details(x);tab(m.label?"damage":"panel");
  message("等级 "+x.level+"　·　武器组 "+x.weapon+"　·　"+variant.selectedOptions[0].textContent+(m?.panel?"":"。仅有玩家与精魂结果。"));
  if(matchMedia("(max-width:740px)").matches)box.querySelector(".sq-main").scrollIntoView({block:"start"});
 }catch(e){if(id===loadId){intro();message(signal.aborted?"计算超时，请检查输入后重试。":String(e.message).slice(0,230),true)}}
 finally{clearTimeout(timer);if(id===loadId){control=null;run.textContent="重新计算";checkUpdate()}}
}
box.querySelectorAll("[data-sq]").forEach(b=>b.onclick=()=>tab(b.dataset.sq));
el("btnSquire").onclick=()=>{
 const now=window.squireImportedBuild?.()||"";
 el("sqRecent").disabled=!now || !!binding;
 if(recent!==now){raw.value=now;recent=now;file.value="";el("sqRoleName").textContent=now?"当前导入角色":"未选文件";el("sqGearName").textContent="自动匹配";reset()}
 box.showModal();
 sourceControls();
 clearInterval(pollTimer);pollTimer=setInterval(checkUpdate,4000);
 checkUpdate();
 raw.focus();
};
function replaceSource(){
 detach();reset();
 file.value="";sources.open=false;sourceControls();
 el("sqRoleName").textContent="未选文件";
}
el("sqRecent").onclick=()=>{replaceSource();raw.value=recent;el("sqRoleName").textContent="当前导入角色";schedule()};
el("sqXML").onchange=async function(){
 const f=this.files[0];if(!f)return;replaceSource();const id=loadId;raw.value="";this.value="";
 try{if(f.size>10000000)throw Error("角色文件过大。");const text=await f.text();if(id===loadId){raw.value=text;el("sqRoleName").textContent=f.name;schedule()}}
 catch(e){if(id===loadId)message(e.message,true)}
};
// Pasting a whole build a second time replaces the previous one, even without Ctrl+A.
raw.onpaste=e=>{
 const text=e.clipboardData?.getData("text/plain")?.trim();
 if(raw.value && text && (/^(?:<\?xml[^>]*>\s*)?<PathOfBuilding2\b/.test(text)||
    (text.length>100 && /^e[A-Za-z0-9_+/=\s-]+$/.test(text))))raw.select();
};
raw.oninput=e=>{replaceSource();el("sqRoleName").textContent=raw.value.trim()?"已输入角色码":"未选文件";if(!e.isComposing)schedule()};
file.onchange=()=>{sourceControls();refresh()};
el("sqRemove").onclick=()=>{if(!file.files.length)SquireGear.clear();file.value="";file.onchange()};
variant.onchange=refresh;run.onclick=calculate;
async function authorize(restore){
 const id=loadId;
 try{
  await (restore?SquireGear.reconnect():SquireGear.connect());
  if(id!==loadId||!box.open)return;
  file.value="";refresh();
 }catch(e){if(e.name!=="AbortError"&&id===loadId)message(e.message,true)}
 finally{sourceControls()}
}
connect.onclick=()=>authorize(false);
reconnect.onclick=()=>authorize(true);
el("sqClear").onclick=()=>{counts.clear();rotationSource="";replaceSource();raw.value="";variant.value="as-is";raw.focus()};
el("sqClose").onclick=()=>box.close();
box.onclose=()=>{clearTimeout(pending);if(control)reset();else if(link.disabled)++loadId};
box.addEventListener("keydown",e=>e.stopPropagation());
intro();
})();
