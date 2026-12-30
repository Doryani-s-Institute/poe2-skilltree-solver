// Exercise the offline modal without shipping character data.
const assert=require("node:assert/strict");
const {chromium}=require("playwright-core");
const {pathToFileURL}=require("node:url");
(async()=>{
 const browser=await chromium.launch({channel:"msedge",headless:true});
 try{
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(pathToFileURL("index.html").href);
  await page.click("#btnSquire");
  await page.evaluate(()=>{
   window.runs=[];
   window.stamp="1:10";
   window.SquireGear={...SquireGear,status:()=>"ready",stamp:async()=>window.stamp};
   window.PoB2Core={...PoB2Core,squire:async(raw,gear,progress,signal,variant)=>{
    const run={raw,gear,signal,variant};
    runs.push(run);
    if(raw==="slow")await new Promise(resolve=>{run.finish=resolve});
    return {ok:true,level:raw==="slow"?90:94,weapon:1,selected:1,index:1,
     spirit:{remaining:0},groups:[],equipmentStamp:window.stamp};
   }};
  });
  const fill=value=>page.fill("#sqRaw",value);
  const ready=n=>page.waitForFunction(n=>runs.length===n && !!document.querySelector("#sqPanel .sq-player"),n);
  await fill("first");await fill("slow");
  await page.waitForFunction(()=>runs.length===1);
  assert.equal(await page.evaluate(()=>{
   const raw=document.querySelector("#sqRaw"),data=new DataTransfer();
   data.setData("text/plain","eJ"+"x".repeat(120));
   raw.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data}));
   return raw.selectionEnd-raw.selectionStart;
  }),4);
  await fill("latest");
  await ready(2);
  assert.deepEqual(await page.evaluate(()=>runs.map(r=>[r.raw,r.signal.aborted])),[["slow",true],["latest",false]]);
  await page.evaluate(()=>runs[0].finish());
  assert.match(await page.textContent("#sqStatus"),/94/);
  assert.ok(await page.locator("#sqSources").evaluate(e=>e.open));
  await page.evaluate(()=>{window.stamp="2:20";window.dispatchEvent(new Event("focus"))});
  await ready(3);
  await page.setInputFiles("#sqGear",{name:"sample.json",mimeType:"application/json",buffer:Buffer.from('{"manual":true}')});
  await ready(4);
  assert.ok(await page.evaluate(()=>runs[3].gear.manual));
  await page.selectOption("#sqVariant","shoes");
  await ready(5);
  assert.equal(await page.evaluate(()=>runs[4].variant),"shoes");
  await fill("other");
  await ready(6);
  assert.ok(await page.evaluate(()=>!runs[5].gear));
  await fill("cleared");await page.click("#sqClear");
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>runs.length),6);
  await page.setInputFiles("#sqXML",{name:"local.xml",mimeType:"text/xml",buffer:Buffer.from("xml-file")});
  await ready(7);
  assert.equal(await page.evaluate(()=>runs[6].raw),"xml-file");
  await fill("closed");await page.click("#sqClose");
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(()=>runs.length),7);
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
