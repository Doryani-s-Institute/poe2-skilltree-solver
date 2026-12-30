// Each session is scoped to one imported character. Reuse the two separate
// Lua states, but load a fresh BUILD for every allocation revision.
function squireLane() {
 let worker, url, idle, pending;
 function close(){
   clearTimeout(idle);
   if(worker)worker.terminate();
   if(url)URL.revokeObjectURL(url);
   worker=url=null;
   if(pending)pending(new DOMException("已取消","AbortError"));
 }
 function submit(xml,query,progress,signal){
  signal?.throwIfAborted();
  if(pending)close();
  clearTimeout(idle);
  return new Promise((resolve,reject)=>{
   const warm=!!worker;
   function finish(err,out){
    if(pending!==finish)return;
    pending=null;
    signal?.removeEventListener("abort",close);
    if(err){close();reject(err);return}
    // The serial worker reports actor exceptions inside a successful
    // player response. Never keep a failed Lua state for the next edit.
    if(!out?.ok || out.actor?.ok===false || out.actor?.links?.error || out.links?.error)close();
    else idle=setTimeout(close,90000);
    resolve(out);
   }
   pending=finish;
   try{
    if(!warm){
     url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
     worker=new Worker(url,{name:"PoB2 live tree"});
    }
    signal?.addEventListener("abort",close,{once:true});
    worker.onerror=e=>finish(Error(e.message||"天赋计算失败"));
    worker.onmessage=({data})=>{
     if(data.progress){progress?.(data.progress);return}
     finish(data.error?Error(data.error):null,data.out);
    };
    worker.postMessage(warm?{xml,query}:{xml,query,wasm,archive,blocks:order.map(id=>host.JewelBlocks[id])});
   }catch(e){finish(e)}
  });
 }
 return Object.freeze({close,submit});
}
// Separate the player and actor states on capable clients. The player
// calculation is authoritative for the active group, level and weapon.
// A speculative actor result never survives a change of that context.
function squireSession(){
 const main=squireLane();
 const actor=navigator.hardwareConcurrency>=4 && (navigator.deviceMemory||4)>=8 ? squireLane() : null;
 let hint=null, revision=0;
 function close(){revision++;hint=null;main.close();actor?.close()}
 async function submit(xml,query,progress,signal){
  const id=++revision;
  if(!actor||!query.slots)return main.submit(xml,query,progress,signal);
  const compute=ctx=>actor.submit(xml,{sq:2,slots:query.slots,xml_set:query.xml_set,...ctx,links:{presence:"both",legacy_panel:true},
    root:"/squire",files:__MANIFEST__},null,signal).catch(e=>{
      signal?.throwIfAborted();
      return {ok:false,error:String(e.message).slice(0,300)};
    });
  const context=hint;
  const [player,guess]=await Promise.all([
    main.submit(xml,{sq:1},progress,signal),
    context?compute(context):null
  ]).catch(error=>{
    // A failed player must also stop its in-flight actor, never a later pair.
    if(id===revision)close();
    throw error;
  });
  if(id!==revision)throw new DOMException("已取消","AbortError");
  if(!player.index||player.level!==query.level||player.weapon!==player.selected){
   hint=null;actor.close();return player;
  }
  const {index,level,weapon}=player;
  if(guess&&context.index===index&&context.level===level&&context.weapon===weapon)player.actor=guess;
  else {
   if(guess)actor.close();
   player.actor=await compute({index,level,weapon});
  }
  if(id!==revision)throw new DOMException("已取消","AbortError");
  hint=player.actor?.ok?{index,level,weapon}:null;
  return player;
 }
 return Object.freeze({submit,close});
}
