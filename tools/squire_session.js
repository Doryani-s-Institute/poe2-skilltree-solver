// Each session is scoped to one imported character. Reuse the two separate
// Lua states, but load a fresh BUILD for every allocation revision.
function squireSession() {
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
    idle=setTimeout(close,90000);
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
