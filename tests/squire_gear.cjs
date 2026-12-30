const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const path=require("node:path");
(async()=>{
 const browser=await chromium.launch({channel:"msedge",headless:true});
 try{
  const page=await browser.newPage({offline:true});
  await page.goto(require("node:url").pathToFileURL(path.resolve("index.html")).href);
  const result=await page.evaluate(async()=>{
   const ids=["a","b","c"].map(v=>v.repeat(64));
   const parts=["Weapon","Offhand","Helm","BodyArmour","Gloves","Boots"];
   const gear=parts.map((part,i)=>({inventoryId:"MercenaryCompanion"+part,id:"item"+i,baseType:"sample",frameType:2}));
   const slots=["Weapon 1","Weapon 2","Helmet","Body Armour","Gloves","Boots"];
   const xml='<PathOfBuilding2><Build level="94"/><Skills><Skill><Gem skillId="SquireCompanionPlayer"/></Skill></Skills><Items>'+
    ids.map((v,i)=>'<Item id="'+(i+1)+'">Unique ID: '+v+'</Item>').join("")+
    '<ItemSet id="1">'+ids.map((v,i)=>'<Slot itemId="'+(i+1)+'"/>').join("")+'</ItemSet>'+
    '<ItemSet id="2">'+slots.map((s,i)=>'<Slot name="'+s+'" itemId="'+(i+10)+'"/>').join("")+'</ItemSet></Items></PathOfBuilding2>';
   let calls=0;
   window.mygo={call:async (method,q)=>{
    const req=JSON.parse(q);
    if(method!=="AppService.SquireEquipment"||req.ids.length!==3)throw Error();
    calls++;return JSON.stringify({squire:gear,matched:3,level:93,date:"test"});
   }};
   const binding={};
   const first=await SquireGear.resolve(xml,null,binding);
   await SquireGear.resolve(xml,null,binding);
   const direct=await SquireGear.resolve(xml.replace("skillId=",'skillMinionItemSet="2" skillId='),null);
   const other={name:"other",equipment:[],squire:gear,level:94};
   const rejects=await SquireGear.resolve(xml,other).then(()=>false,()=>true);
   const manual=await SquireGear.resolve(xml,{schema:"pob-bridge.squire.v1"});
   gear[0]=gear[1];
   const bad=await SquireGear.resolve(xml,null);
   return [first.gear?.level,first.note.includes("93"),direct.set,calls,rejects,!manual.gear,!bad.gear];
  });
  assert.deepEqual(result,[94,true,2,2,true,true,true]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
