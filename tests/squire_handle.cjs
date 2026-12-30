const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const webcrypto=globalThis.crypto||require("node:crypto").webcrypto;

const squireSrc=fs.readFileSync(path.resolve(__dirname,"../src/frontend/js/squire_gear.js"),"utf8");

function parseXml(xml){
 const root={tag:"#doc",attrs:{},children:[],parentNode:null,text:""};
 const stack=[root];
 const tagRe=/<(\/?)([A-Za-z0-9_:-]+)([^>]*?)(\/?)>/g;
 let last=0,m;
 while((m=tagRe.exec(xml))){
  const cur=stack[stack.length-1];
  if(m.index>last)cur.text+=xml.slice(last,m.index);
  last=tagRe.lastIndex;
  const [,closing,tag,rawAttrs,selfClosing]=m;
  if(closing){
   if(stack.length>1&&stack[stack.length-1].tag===tag)stack.pop();
   continue;
  }
  const attrs={};
  const attrRe=/([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let am;
  while((am=attrRe.exec(rawAttrs)))attrs[am[1]]=am[2]??am[3]??"";
  const node={tag,attrs,children:[],parentNode:cur,text:""};
  cur.children.push(node);
  if(!selfClosing)stack.push(node);
 }
 function hydrate(node){
  node.getAttribute=k=>Object.prototype.hasOwnProperty.call(node.attrs,k)?node.attrs[k]:null;
  Object.defineProperty(node,"textContent",{get(){
   return node.text+node.children.map(c=>c.textContent).join("");
  }});
  const matchOne=(el,sel)=>{
   const am=sel.match(/^([A-Za-z0-9_:-]+)(?:\[([A-Za-z0-9_:-]+)="([^"]*)"\])?$/);
   if(!am)return false;
   return el.tag===am[1]&&(!am[2]||el.getAttribute(am[2])===am[3]);
  };
  node.querySelectorAll=sel=>{
   const trimmed=sel.trim();
   if(trimmed.startsWith(":scope > ")){
    const sub=trimmed.slice(9).trim();
    return node.children.filter(c=>matchOne(c,sub));
   }
   const out=[];
   const walk=cur=>{
    for(const c of cur.children){
     if(matchOne(c,trimmed))out.push(c);
     walk(c);
    }
   };
   walk(node);
   return out;
  };
  node.querySelector=sel=>node.querySelectorAll(sel)[0]||null;
  for(const c of node.children)hydrate(c);
  return node;
 }
 return hydrate(root);
}

function createFakeIDB(backing=new Map(),opts={}){
 const state={openCalls:0,putCalls:0,getCalls:0,deleteCalls:0,lastPut:undefined,opts};
 const schedule=fn=>queueMicrotask(fn);
 const idb={
  open(name){
   state.openCalls++;
   if(state.opts.failOpenThrow)throw Object.assign(new Error("IDB blocked"),{name:"SecurityError"});
   const req={result:null,error:null,onupgradeneeded:null,onsuccess:null,onerror:null,onblocked:null};
   schedule(()=>{
    if(state.opts.failOpenError){req.error=new Error("open failed");req.onerror?.();return;}
    if(state.opts.blockOpen){req.onblocked?.();return;}
    let dbStores=backing.get(name);
    const needUpgrade=!dbStores;
    if(!dbStores){dbStores=new Map();backing.set(name,dbStores);}
    const db={
     objectStoreNames:{contains:s=>dbStores.has(s)},
     createObjectStore(s){if(!dbStores.has(s))dbStores.set(s,new Map());return {};},
     close(){},
     transaction(storeName){
      if(!dbStores.has(storeName))throw Object.assign(new Error("No store"),{name:"NotFoundError"});
      const storeMap=dbStores.get(storeName);
      const tx={oncomplete:null,onerror:null,onabort:null};
      const finish=ok=>{if(ok)tx.oncomplete?.();else tx.onerror?.();};
      tx.objectStore=s=>{
       if(s!==storeName)throw new Error("Wrong store");
       return {
        get(key){
         state.getCalls++;
         if(state.opts.failGetThrow)throw new Error("get throw");
         const snapshot=storeMap.get(key);
         const r={result:undefined,onsuccess:null,onerror:null};
         const run=()=>{
          if(state.opts.failGetError){r.onerror?.();finish(false);return;}
          r.result=snapshot;
          r.onsuccess?.();
          finish(true);
         };
         if(state.opts.pauseGet)state.opts.pauseGet.push(run);
         else schedule(run);
         return r;
        },
        put(val,key){
         state.putCalls++;
         if(state.opts.failPutThrow)throw Object.assign(new Error("DataCloneError"),{name:"DataCloneError"});
         const r={onsuccess:null,onerror:null};
         schedule(()=>{
          if(state.opts.failPutError){r.onerror?.();finish(false);return;}
          state.lastPut=val;
          storeMap.set(key,val);
          r.onsuccess?.();
          finish(true);
         });
         return r;
        },
        delete(key){
         state.deleteCalls++;
         if(state.opts.failDeleteThrow)throw new Error("delete throw");
         const r={onsuccess:null,onerror:null};
         const run=()=>{
          if(state.opts.failDeleteError){r.onerror?.();finish(false);return;}
          storeMap.delete(key);
          r.onsuccess?.();
          finish(true);
         };
         if(state.opts.pauseDelete)state.opts.pauseDelete.push(run);
         else schedule(run);
         return r;
        }
       };
      };
      return tx;
     }
    };
    req.result=db;
    if(needUpgrade)req.onupgradeneeded?.();
    req.onsuccess?.();
   });
   return req;
  }
 };
 return {idb,state,backing};
}

function loadSquire(overrides={}){
 const sandbox={
  DOMParser:class{parseFromString(text){return parseXml(text);}},
  crypto:webcrypto,
  TextEncoder,
  console,
  ...overrides
 };
 vm.runInNewContext(squireSrc,sandbox,{filename:"squire_gear.js"});
 return sandbox;
}

const flush=()=>new Promise(r=>setImmediate(r));

function makeFixtures(){
 const ids=["a","b","c"].map(v=>v.repeat(64));
 const parts=["Weapon","Offhand","Helm","BodyArmour","Gloves","Boots"];
 const gear=parts.map((part,i)=>({inventoryId:"MercenaryCompanion"+part,id:"item"+i,baseType:"sample",frameType:2}));
 const slots=["Weapon 1","Weapon 2","Helmet","Body Armour","Gloves","Boots"];
 const xml='<PathOfBuilding2><Build level="94"/><Skills><Skill><Gem skillId="SquireCompanionPlayer"/></Skill></Skills><Items>'+
  ids.map((v,i)=>'<Item id="'+(i+1)+'">Unique ID: '+v+'</Item>').join("")+
  '<ItemSet id="1">'+ids.map((v,i)=>'<Slot itemId="'+(i+1)+'"/>').join("")+'</ItemSet>'+
  '<ItemSet id="2">'+slots.map((s,i)=>'<Slot name="'+s+'" itemId="'+(i+10)+'"/>').join("")+'</ItemSet></Items></PathOfBuilding2>';
 const response={name:"Hero",level:93,equipment:ids.map(id=>({id})),squire:gear};
 return {ids,gear,xml,response};
}

function createHandle(spec={}){
 const payload=spec.payload||makeFixtures().response;
 const fileState={
  text:spec.text??JSON.stringify(payload),
  lastModified:spec.lastModified??1700000001000,
  size:spec.size??1234
 };
 const h={
  kind:spec.kind??"file",
  name:spec.name??"poe_api_response.json",
  perm:spec.perm??"granted",
  fileState,
  queryCalls:0,
  requestCalls:0,
  getFileCalls:0,
  getFileError:spec.getFileError||null,
  onRequest:spec.onRequest||null,
  async queryPermission(opts){
   assert.equal(opts?.mode,"read");
   h.queryCalls++;
   if(h.queryError)throw h.queryError;
   return h.perm;
  },
  async requestPermission(opts){
   assert.equal(opts?.mode,"read");
   h.requestCalls++;
   if(h.onRequest)return h.onRequest(opts);
   return h.perm;
  },
  async getFile(){
   h.getFileCalls++;
   if(h.getFileError)throw h.getFileError;
   return {
    lastModified:fileState.lastModified,
    size:fileState.size,
    async text(){return fileState.text;}
   };
  }
 };
 if(spec.omitQueryPermission)delete h.queryPermission;
 if(spec.omitRequestPermission)delete h.requestPermission;
 return h;
}

function getAllStoredValues(backing){
 const out=[];
 for(const db of backing.values()){
  for(const store of db.values()){
   for(const val of store.values())out.push(val);
  }
 }
 return out;
}

(async()=>{
 const {xml,response,gear}=makeFixtures();

 // 1. Connect saves ONLY exact-name handle; reload auto-restores granted handle; stamp tracks updates.
 {
  const backing=new Map();
  const fake1=createFakeIDB(backing);
  const wrong=createHandle({name:"other.json"});
  const h1=createHandle({lastModified:1700000001000,size:1234});
  let pickQueue=[wrong,h1];
  const env1=loadSquire({
   indexedDB:fake1.idb,
   showOpenFilePicker:async()=>[pickQueue.shift()]
  });
  assert.equal(env1.SquireGear.status(),"none");
  await assert.rejects(()=>env1.SquireGear.connect(),/poe_api_response\.json/);
  assert.equal(env1.SquireGear.status(),"none");
  assert.equal(getAllStoredValues(backing).length,0);

  await env1.SquireGear.connect();
  assert.equal(env1.SquireGear.status(),"ready");
  const stored=getAllStoredValues(backing);
  assert.equal(stored.length,1);
  assert.equal(stored[0],h1);
  assert.equal(stored[0].name,"poe_api_response.json");
  assert.equal("character" in stored[0],false);
  assert.equal("squire" in stored[0],false);

  const res1=await env1.SquireGear.resolve(xml,null);
  assert.equal(res1.gear?.level,94);
  assert.equal(res1.stamp,"1700000001000:1234");
  assert.equal(await env1.SquireGear.stamp(),"1700000001000:1234");

  h1.fileState.lastModified=1700000002000;
  h1.fileState.size=2345;
  assert.equal(await env1.SquireGear.stamp(),"1700000002000:2345");
  assert.equal(h1.requestCalls,0);

  // Simulated reload: fresh VM context sharing the same IndexedDB backing store.
  const fake2=createFakeIDB(backing);
  const env2=loadSquire({indexedDB:fake2.idb});
  assert.equal(env2.SquireGear.status(),"none");
  const res2=await env2.SquireGear.resolve(xml,null);
  assert.equal(env2.SquireGear.status(),"ready");
  assert.equal(res2.gear?.level,94);
  assert.equal(res2.stamp,"1700000002000:2345");
  assert.equal(await env2.SquireGear.stamp(),"1700000002000:2345");
  assert.equal(h1.requestCalls,0);
 }

 // 2. Reload with prompt handle: no popup, Chinese hint, immediate user-gesture reconnect.
 {
  const backing=new Map();
  const h1=createHandle({perm:"granted",lastModified:1700000010000,size:555});
  const fake1=createFakeIDB(backing);
  const env1=loadSquire({indexedDB:fake1.idb,showOpenFilePicker:async()=>[h1]});
  await env1.SquireGear.connect();

  // Reopen after browser drops read grant to "prompt".
  h1.perm="prompt";
  let inUserGesture=false;
  let gestureObserved=false;
  h1.onRequest=()=>{
   gestureObserved=inUserGesture;
   h1.perm="granted";
   return Promise.resolve("granted");
  };
  const fake2=createFakeIDB(backing);
  const env2=loadSquire({indexedDB:fake2.idb});
  const promptRes=await env2.SquireGear.resolve(xml,null);
  assert.equal(env2.SquireGear.status(),"prompt");
  assert.equal(promptRes.gear,undefined);
  assert.equal(promptRes.stamp,undefined);
  assert.match(promptRes.note,/poe_api_response\.json/);
  assert.match(promptRes.note,/权限/);
  assert.equal(h1.requestCalls,0);
  assert.equal(h1.getFileCalls,0);
  assert.equal(await env2.SquireGear.stamp(),"");
  assert.equal(h1.requestCalls,0);

  // User click must invoke requestPermission synchronously before any await.
  inUserGesture=true;
  const reconnectPromise=env2.SquireGear.reconnect();
  inUserGesture=false;
  await reconnectPromise;
  assert.equal(gestureObserved,true);
  assert.equal(h1.requestCalls,1);
  assert.equal(env2.SquireGear.status(),"ready");

  const after=await env2.SquireGear.resolve(xml,null);
  assert.equal(after.gear?.level,94);
  assert.equal(after.stamp,"1700000010000:555");
  assert.equal(await env2.SquireGear.stamp(),"1700000010000:555");
 }

 // 3. reconnect() unavailable / dismissed / denied / error cases clearly instruct re-selection.
 {
  const envNone=loadSquire({indexedDB:createFakeIDB().idb});
  await assert.rejects(()=>envNone.SquireGear.reconnect(),/重新选择/);

  // Dismissed (stays prompt)
  const backing=new Map();
  const h=createHandle({perm:"granted"});
  const env1=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h]});
  await env1.SquireGear.connect();
  h.perm="prompt";
  h.onRequest=()=>Promise.resolve("prompt");
  const env2=loadSquire({indexedDB:createFakeIDB(backing).idb});
  await env2.SquireGear.resolve(xml,null);
  assert.equal(env2.SquireGear.status(),"prompt");
  await assert.rejects(()=>env2.SquireGear.reconnect(),/重新选择/);
  assert.equal(env2.SquireGear.status(),"prompt");

  // Denied (resets to none and forgets persisted handle)
  h.onRequest=()=>Promise.resolve("denied");
  await assert.rejects(()=>env2.SquireGear.reconnect(),/重新选择/);
  assert.equal(env2.SquireGear.status(),"none");
  await flush();
  assert.equal(getAllStoredValues(backing).length,0);

  // requestPermission throws (resets to none and instructs re-selection)
  const h2=createHandle({perm:"granted"});
  const env3=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h2]});
  await env3.SquireGear.connect();
  h2.perm="prompt";
  h2.onRequest=()=>Promise.reject(Object.assign(new Error("gone"),{name:"NotFoundError"}));
  const env4=loadSquire({indexedDB:createFakeIDB(backing).idb});
  await env4.SquireGear.resolve(xml,null);
  await assert.rejects(()=>env4.SquireGear.reconnect(),/重新选择/);
  assert.equal(env4.SquireGear.status(),"none");
 }

 // 4. Permission expiry while loaded (granted -> prompt / denied / NotAllowedError).
 {
  const h=createHandle({perm:"granted",lastModified:1700000020000,size:777});
  const env=loadSquire({indexedDB:createFakeIDB().idb,showOpenFilePicker:async()=>[h]});
  await env.SquireGear.connect();
  assert.equal(await env.SquireGear.stamp(),"1700000020000:777");

  h.perm="prompt";
  assert.equal(await env.SquireGear.stamp(),"");
  assert.equal(env.SquireGear.status(),"prompt");
  assert.equal(h.requestCalls,0);
  const expired=await env.SquireGear.resolve(xml,null);
  assert.equal(expired.gear,undefined);
  assert.match(expired.note,/权限/);
  assert.equal(h.requestCalls,0);

  h.perm="denied";
  const denied=await env.SquireGear.resolve(xml,null);
  assert.equal(denied.gear,undefined);
  assert.equal(env.SquireGear.status(),"none");
  assert.equal(await env.SquireGear.stamp(),"");

  // Handle without queryPermission throwing NotAllowedError on getFile()
  const hNoQuery=createHandle({
   omitQueryPermission:true,
   getFileError:Object.assign(new Error("revoked"),{name:"NotAllowedError"})
  });
  const envNoQ=loadSquire({indexedDB:createFakeIDB().idb,showOpenFilePicker:async()=>[hNoQuery]});
  await envNoQ.SquireGear.connect();
  assert.equal(await envNoQ.SquireGear.stamp(),"");
  assert.equal(envNoQ.SquireGear.status(),"prompt");
 }

 // 5. connect() always re-selects; canceling picker preserves existing handle.
 {
  const backing=new Map();
  const h1=createHandle({lastModified:1000,size:100});
  const h2=createHandle({lastModified:2000,size:200});
  let pickerCalls=0;
  const actions=[async()=>[h1],async()=>[h2],async()=>{throw Object.assign(new Error("cancel"),{name:"AbortError"});}];
  const env=loadSquire({
   indexedDB:createFakeIDB(backing).idb,
   showOpenFilePicker:async()=>{pickerCalls++;return actions.shift()();}
  });
  await env.SquireGear.connect();
  assert.equal(await env.SquireGear.stamp(),"1000:100");
  await env.SquireGear.connect();
  assert.equal(pickerCalls,2);
  assert.equal(await env.SquireGear.stamp(),"2000:200");
  assert.equal(getAllStoredValues(backing)[0],h2);
  await assert.rejects(()=>env.SquireGear.connect(),/cancel/);
  assert.equal(pickerCalls,3);
  assert.equal(env.SquireGear.status(),"ready");
  assert.equal(await env.SquireGear.stamp(),"2000:200");
 }

 // 6. clear() sync reset + async forget + anti-resurrection against stale async ops.
 {
  const backing=new Map();
  const h1=createHandle({perm:"granted",lastModified:3000,size:300});
  const env1=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h1]});
  await env1.SquireGear.connect();
  assert.equal(env1.SquireGear.status(),"ready");

  env1.SquireGear.clear();
  assert.equal(env1.SquireGear.status(),"none");
  assert.equal(await env1.SquireGear.stamp(),"");
  await flush();
  assert.equal(getAllStoredValues(backing).length,0);

  // Reload after clear: nothing restored.
  const envAfterClear=loadSquire({indexedDB:createFakeIDB(backing).idb});
  const resAfterClear=await envAfterClear.SquireGear.resolve(xml,null);
  assert.equal(resAfterClear.gear,undefined);
  assert.equal(envAfterClear.SquireGear.status(),"none");

  // Anti-resurrection A: clear() while restore's idbGet() is in flight.
  const envSeed=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h1]});
  await envSeed.SquireGear.connect();
  const pauseGet=[];
  const envRaceA=loadSquire({indexedDB:createFakeIDB(backing,{pauseGet}).idb});
  const inflightResolve=envRaceA.SquireGear.resolve(xml,null);
  await flush();
  assert.equal(pauseGet.length,1);
  envRaceA.SquireGear.clear();
  assert.equal(envRaceA.SquireGear.status(),"none");
  pauseGet.shift()();
  const staleRes=await inflightResolve;
  assert.equal(staleRes.gear,undefined);
  assert.equal(envRaceA.SquireGear.status(),"none");
  assert.equal(await envRaceA.SquireGear.stamp(),"");
  await flush();
  assert.equal(getAllStoredValues(backing).length,0);

  // Anti-resurrection B: clear() while reconnect()'s requestPermission is in flight.
  const hPrompt=createHandle({perm:"granted"});
  const envSeedB=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[hPrompt]});
  await envSeedB.SquireGear.connect();
  hPrompt.perm="prompt";
  let resolveReq;
  hPrompt.onRequest=()=>new Promise(r=>{resolveReq=r;});
  const envRaceB=loadSquire({indexedDB:createFakeIDB(backing).idb});
  await envRaceB.SquireGear.resolve(xml,null);
  assert.equal(envRaceB.SquireGear.status(),"prompt");
  const inflightReconnect=envRaceB.SquireGear.reconnect();
  envRaceB.SquireGear.clear();
  assert.equal(envRaceB.SquireGear.status(),"none");
  resolveReq("granted");
  await assert.rejects(()=>inflightReconnect,/重新选择/);
  assert.equal(envRaceB.SquireGear.status(),"none");
  assert.equal(await envRaceB.SquireGear.stamp(),"");
  await flush();

  // Anti-resurrection C: clear() while connect()'s picker is in flight.
  let resolvePick;
  const envRaceC=loadSquire({
   indexedDB:createFakeIDB(backing).idb,
   showOpenFilePicker:()=>new Promise(r=>{resolvePick=r;})
  });
  const inflightConnect=envRaceC.SquireGear.connect();
  envRaceC.SquireGear.clear();
  resolvePick([createHandle()]);
  await inflightConnect;
  assert.equal(envRaceC.SquireGear.status(),"none");
  await flush();
  assert.equal(getAllStoredValues(backing).length,0);
 }

 // 7. Persistence unsupported or failing never blocks current read.
 {
  const cases=[
   {name:"missing indexedDB",idb:undefined},
   {name:"open throws",idb:createFakeIDB(new Map(),{failOpenThrow:true}).idb},
   {name:"open onerror",idb:createFakeIDB(new Map(),{failOpenError:true}).idb},
   {name:"put throws DataCloneError",idb:createFakeIDB(new Map(),{failPutThrow:true}).idb},
   {name:"put onerror",idb:createFakeIDB(new Map(),{failPutError:true}).idb},
   {name:"get onerror",idb:createFakeIDB(new Map(),{failGetError:true}).idb},
   {name:"delete onerror",idb:createFakeIDB(new Map(),{failDeleteError:true}).idb}
  ];
  for(const tc of cases){
   const h=createHandle({lastModified:4000,size:400});
   const env=loadSquire({indexedDB:tc.idb,showOpenFilePicker:async()=>[h]});
   const before=await env.SquireGear.resolve(xml,null);
   assert.equal(before.gear,undefined,tc.name+": before connect");
   await env.SquireGear.connect();
   assert.equal(env.SquireGear.status(),"ready",tc.name+": status");
   const res=await env.SquireGear.resolve(xml,null);
   assert.equal(res.gear?.level,94,tc.name+": resolve gear");
   assert.equal(res.stamp,"4000:400",tc.name+": resolve stamp");
   assert.equal(await env.SquireGear.stamp(),"4000:400",tc.name+": stamp");
   env.SquireGear.clear();
   assert.equal(env.SquireGear.status(),"none",tc.name+": clear");
   await flush();
  }
 }

 // 8. Desktop mygo never reads historical browser authorization and passes through found.stamp.
 {
  const backing=new Map();
  const h=createHandle({perm:"granted",lastModified:5000,size:500});
  const envBrowser=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h]});
  await envBrowser.SquireGear.connect();

  const fakeDesktop=createFakeIDB(backing);
  let mygoCalls=0;
  const envDesktop=loadSquire({
   indexedDB:fakeDesktop.idb,
   mygo:{
    call:async(method,q)=>{
     const req=JSON.parse(q);
     assert.equal(method,"AppService.SquireEquipment");
     assert.equal(req.ids.length,3);
     mygoCalls++;
     return JSON.stringify({squire:gear,matched:3,level:93,date:"desktop",stamp:"1700009999000:4096"});
    }
   }
  });
  const deskRes=await envDesktop.SquireGear.resolve(xml,null);
  assert.equal(mygoCalls,1);
  assert.equal(fakeDesktop.state.openCalls,0);
  assert.equal(h.queryCalls,0);
  assert.equal(h.getFileCalls,0);
  assert.equal(deskRes.gear?.level,94);
  assert.equal(deskRes.stamp,"1700009999000:4096");
  assert.equal(envDesktop.SquireGear.status(),"none");
  assert.equal(await envDesktop.SquireGear.stamp(),"");
  assert.equal(fakeDesktop.state.openCalls,0);
 }

 // 9. Priority (manual > embedded > auto) preserved and invalid persisted handle ignored.
 {
  const backing=new Map();
  const h=createHandle({perm:"granted",lastModified:6000,size:600});
  const env=loadSquire({indexedDB:createFakeIDB(backing).idb,showOpenFilePicker:async()=>[h]});
  await env.SquireGear.connect();

  const embeddedXml=xml.replace("skillId=",'skillMinionItemSet="2" skillId=');
  const manualBypass=await env.SquireGear.resolve(embeddedXml,{schema:"pob-bridge.squire.v1"});
  assert.equal(manualBypass.gear,undefined);
  assert.equal(h.getFileCalls,0);

  const manualRes=await env.SquireGear.resolve(embeddedXml,response);
  assert.equal(manualRes.gear?.level,94);
  assert.equal(manualRes.stamp,undefined);
  assert.equal(h.getFileCalls,0);

  const embeddedRes=await env.SquireGear.resolve(embeddedXml,null);
  assert.equal(embeddedRes.set,2);
  assert.equal(h.getFileCalls,0);

  const autoRes=await env.SquireGear.resolve(xml,null);
  assert.equal(autoRes.gear?.level,94);
  assert.equal(autoRes.stamp,"6000:600");
  assert.equal(h.getFileCalls,1);

  // Corrupted/wrong-name handle injected into IDB is ignored on reload.
  const badBacking=new Map([["poe2-squire-gear",new Map([["handles",new Map([["pob2-cache",createHandle({name:"wrong.json"})]])]])]]);
  const envBad=loadSquire({indexedDB:createFakeIDB(badBacking).idb});
  const badRes=await envBad.SquireGear.resolve(xml,null);
  assert.equal(badRes.gear,undefined);
  assert.equal(envBad.SquireGear.status(),"none");
 }

 console.log("squire_handle tests passed");
})().catch(e=>{console.error(e);process.exitCode=1;});
