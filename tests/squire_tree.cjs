"use strict";
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const path=require("node:path");
const {pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({channel:"msedge",headless:true});
 try{
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(__dirname,"../index.html")).href);
  const result=await page.evaluate(()=>{
   const xml='<PathOfBuilding2><Build/><Tree activeSpec="2"><Spec nodes="777"/><Spec treeVersion="1_0" nodes="10,11,12,13,98" weaponSet1="11"><WeaponSet2 nodes="12"/><Sockets><Socket nodeId="12" itemId="6"/></Sockets><Overrides><AttributeOverride strNodes="10" intNodes="98" dexNodes=""/><VariantOverride nodeId="13" effectId="44"/></Overrides></Spec></Tree><Skills/><Items/></PathOfBuilding2>';
   const plan={classId:3,ascId:"Duelist2",allocated:new Set(["10"]),ascAllocated:["13"],choices:{10:"str",13:"44"},weaponSets:{1:["11"],2:["12"]}};
   const initial=SquireTree.capture(plan);
   const same=SquireTree.apply(xml,initial,initial);
   plan.allocated.add("14");plan.choices[10]="dex";plan.choices[13]="45";
   plan.weaponSets={1:[],2:["11"],3:["15"]};
   const next=SquireTree.capture(plan);
   const doc=new DOMParser().parseFromString(SquireTree.apply(xml,initial,next),"application/xml");
   const spec=SquireTree.specOf(doc);
   let rejected=false;
   try{SquireTree.apply(xml,initial,{...next,classId:4})}catch{rejected=true}
   return {same:same===xml,others:doc.querySelector("Spec").getAttribute("nodes"),nodes:spec.getAttribute("nodes").split(",").sort(),
    ws:[1,2,3].map(k=>spec.querySelector("WeaponSet"+k)?.getAttribute("nodes")||""),
    old:spec.hasAttribute("weaponSet1"),choices:SquireTree.readChoices(spec),item:spec.querySelector("Socket").getAttribute("itemId"),rejected};
  });
  assert.deepEqual(result,{same:true,others:"777",nodes:["10","11","13","14","15","98"],ws:["","11","15"],old:false,choices:{10:"dex",13:"45",98:"int"},item:"6",rejected:true});
  assert.deepEqual(errors,[]);
  console.log("PASS Squire tree projection and original role isolation");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
