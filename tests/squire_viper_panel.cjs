// Numeric tooltip fixture only. Keep character codes, names and gear files out of the repo.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
const hand=(crit,physical,fire,cold,lightning,chaos)=>({crit,bonus:202,physical,fire,cold,lightning,chaos});
const input={level:19,strike:{
 main:hand(48.69,[2080,6206],[801,1243],[580,912],[111,1713],[990,2793]),
 off:hand(37.57,[1000,3135],[801,1243],[1188,1989],[332,6051],[921,3443])
},serpent:{
 main:hand(48.69,[1457,4346],[561,871],[406,639],[77,1200],[694,1956]),
 off:hand(37.57,[700,2195],[561,871],[832,1393],[232,4238],[645,2411])
}};
(async()=>{
 const b=await chromium.launch({channel:"msedge",headless:true});
 try{
  const p=await b.newPage({offline:true});
  await p.goto(pathToFileURL("index.html").href);
  await p.click("#btnSquire");
  await p.evaluate(input=>{
   const id="VipersBitePlayer";
   window.PoB2Core={...PoB2Core,squire:async raw=>{
    const skill={id,level:19,source_index:1,hit:true,attack_hands:["Weapon 1","Weapon 2"]};
    const row={id,viper:structuredClone(input),average_damage:1,hit_dps:9999999};
    if(raw==="invalid")delete row.viper.strike.main.physical;
    const gear=Object.fromEntries(["Helmet","Body Armour","Weapon 1","Weapon 2","Gloves","Boots"].map(k=>[k,{}]));
    const actor={ok:true,level:92,attributes:{},owner_attributes:{},gear,gems:[{id,enabled:raw!=="disabled"}],
     skills:[skill],links:{skills:[row],squire_after:{},player_after:{}}};
    return {ok:true,index:1,actor,weapon:1,selected:1,level:93,spirit:{remaining:0},groups:[]};
   }};
  },input);
  const load=async value=>{
   await p.fill("#sqRaw",value);
   await p.waitForFunction(()=>document.querySelector("#sqStatus[data-error]")||document.querySelector("#sqStatus").textContent.includes("等级 93"));
   assert.equal(await p.locator("#sqStatus[data-error]").count(),0,await p.locator("#sqStatus").textContent());
  };
  await load("active");
  const panel=p.locator("#sqDamagePanel");
  assert.ok(await panel.isVisible());
  const averages=await panel.locator(".sq-stats b").allTextContents();
  assert.equal(averages[0],"17482.63");
  // Calculating with the rounded crit fields on the tooltip leaves one cent
  // between the visible serpent value (12243.77) and the reconstructed mean.
  assert.equal(averages[1],"12243.76");
  const rows=await panel.locator("tbody tr").evaluateAll(list=>list.map(r=>Array.from(r.cells,c=>c.textContent)));
  assert.deepEqual(rows[0].slice(1),["4562 - 12867","3195 - 9012"]);
  assert.deepEqual(rows[8].slice(1),["4242 - 15861","2970 - 11108"]);
  assert.doesNotMatch(await panel.textContent(),/DPS|Boss|循环|穿刺|流血|9999999/i);
  assert.equal(await p.locator("[data-sq=hits], #sqHits, #sqDamagePanel input").count(),0);
  await p.setViewportSize({width:390,height:844});
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  for(const value of ["disabled","invalid"]){
   await load(value);
   assert.equal(await panel.locator("table").count(),0);
   assert.equal(await p.locator("#sqPanel .sq-overview").count(),0);
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
