function binary(data) {
 if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data);
 const s=atob(data), b=new Uint8Array(s.length);
 for(let i=0;i<s.length;i++) b[i]=s.charCodeAt(i);
 return b;
}
// A prepared worker belongs to one scan. Other shards may only receive a
// snapshot of this scan's imported character through the private message port.
let ready,accept;
const image=new Promise(resolve=>{ready=resolve});
const input=new Promise(resolve=>{accept=resolve});
self.onmessage=async({data})=>{
 if(data.image){ready(data.image);return}
 if(data.resume){accept(data);return}
 let report=!data.warm;
 const progress=msg=>{if(report)self.postMessage({progress:msg})};
 try{
  self.WEB_WASM=binary(data.wasm);
  const factory=new wasmoon.LuaFactory("glue.wasm");
  const vm=await factory.getLuaModule();
  progress("正在解压 PoB2 游戏数据…");
  const files=fflate.unzipSync(binary(data.archive));
  for(const name of Object.keys(files)){
   if(name.startsWith("rank/")){
    files[name.slice(5)]=files[name];
    delete files[name];
   }
  }
  const key='Data/TimelessJewelData/UndyingHateOverrides.zip';
  const header=files[key], table=new Uint8Array(21012415);
  let pos=header.length;
  table.set(header);
  for(const b of data.blocks){
   const block=binary(b);
   table.set(block,pos);
   pos+=block.length;
  }
  if(pos!==table.length)throw Error("亵渎数据缺失");
  files[key]=table;
  const peer=data.query?.shard ? await image : null;
  const out=await runPoB(vm,factory,files,data.xml,data.query,progress,peer,
   data.warm ? async()=>{data=await input;report=true;return data} : null);
  if(!out.ok)throw Error(out.error||"PoB2 未返回结果");
  if(data.query) {
   if(out.observed && !out.total)out.observed=[];
   if(out.total>out.scanned || out.rows && out.total && out.rows.length!==Math.min(data.query.top,out.total))
    throw Error("候选数量不完整");
   for(const key of ['rows','other']){
    if(!out.total)out[key]=[];
    for(const row of out[key]){
     if(!Array.isArray(row.landings))row.landings=[];
     if(!Number.isFinite(row.dps)||!Number.isFinite(row.ehp))throw Error("候选的 DPS 或 EHP 无效");
    }
   }
  }
  const base=out.baseline||out;
  if(!Number.isFinite(base.dps)||!Number.isFinite(base.ehp))throw Error("角色未提供有效的主技能 DPS 与 EHP");
  self.postMessage({out});
 }catch(e){ self.postMessage({error:String(e?.message||e).slice(0,1100)}) }
};
