async function runPoB(vm, factory, files, xml, query, progress, image, resume) {
 const mod=vm.module;
 for(const path of Object.keys(files))factory.mountFileSync(vm,"/"+path,files[path]);
 let L=vm.luaL_newstate();
 vm.luaL_openlibs(L);
 let ptr=mod._realloc(0,4);
 const callbacks=[];
 const bind=(name,func)=>{
   const callback=mod.addFunction(state=>{
    const addr=mod._lua_tolstring(state,1,ptr);
    const data=mod.HEAPU8.subarray(addr,addr+mod.getValue(ptr,'i32'));
    const buf=func(data);
    const mem=mod._realloc(0,buf.length+1);
    mod.HEAPU8.set(buf,mem);
    mod._lua_pushlstring(state,mem,buf.length);
    mod._realloc(mem,0);
    return 1;
   },"ii");
   callbacks.push(callback);
   vm.lua_pushcclosure(L,callback,0);
   vm.lua_setglobal(L,name);
 };
 bind("Inflate",fflate.unzlibSync);
 bind("Deflate",x=>fflate.zlibSync(x));
 {
  let last=-Infinity;
  const callback=mod.addFunction(state=>{
   const now=performance.now();
   if(now-last>160){
    last=now;
    const val=i=>vm.lua_tonumberx(state,i,null);
    const socket=query.sockets.find(s=>s.id===val(4));
    progress((socket?.code||"")+" · 当前种子 "+val(3)+" · 累计扫描 "+val(1).toLocaleString()+" 组 · 已重算 "+val(2)+" 次"+(query.parts>1?"（第 1 组，共 "+query.parts+" 组）":""));
   }
   return 0;
  },"ii");
  vm.lua_pushcclosure(L,callback,0);
  callbacks.push(callback);
  vm.lua_setglobal(L,"WEB_PROGRESS");
 }
 // Restore only complete snapshots taken between protected calls. C callbacks
 // must have the exact same WASM table indices on the builder and each peer.
 const header=()=>new Uint32Array([0x504f4232,mod.HEAPU8.length,L,ptr,...callbacks]);
 const exec=(fn,n=1)=>{
  if(fn()||vm.lua_pcallk(L,0,n,0,0,null))throw Error(vm.lua_tolstring(L,-1,null));
 };
 if(!image){
  exec(()=>vm.luaL_loadfilex(L,"/browser.lua",null),0);
  if(resume)({xml,query}=await resume());
 }else{
 const size=header().byteLength;
 const [magic,length,state,slot,...ids]=new Uint32Array(await image.slice(0,size).arrayBuffer());
 if(magic!==0x504f4232 || length!==image.size-size || !state || state>=length || !slot || slot>=length ||
    ids.length!==callbacks.length || ids.some((id,i)=>id!==callbacks[i]))throw Error("WASM 计算环境不匹配");
 // The temporary allocation grows linear memory. Restoring all of it also
 // restores the allocator and the original Lua state, stack and string buffer.
 if(!mod._malloc(length)||mod.HEAPU8.length<length)throw Error("内存不足");
 L=state;ptr=slot;
 const reader=image.slice(size).stream().getReader();
 let pos=0;
 for(;;){
  const {value,done}=await reader.read();
  if(done)break;
  mod.HEAPU8.set(value,pos);
  pos+=value.length;
 }
 if(pos!==length)throw Error("PoB2 静态数据不完整");
 }
 return executeQuery(vm,L,xml,query,progress,header);
}
function executeQuery(vm,L,xml,query,progress,header){
 const mod=vm.module;
 const exec=(fn,n=1)=>{
  if(fn()||vm.lua_pcallk(L,0,n,0,0,null))throw Error(vm.lua_tolstring(L,-1,null));
 };
 vm.lua_settop(L,0);
 const bytes=new TextEncoder();
 if(!query?.shard)mod.FS.writeFile('/tmp/character.xml',bytes.encode(xml));
 if(query){
  vm.lua_pushboolean(L,1);vm.lua_setglobal(L,"WEB_RANK");
  if(!query.shard){
   progress("正在导入角色并计算基准…");
   vm.lua_getglobal(L,"WEB_IMPORT");
   exec(()=>0,0);
   if(query.parts>1){
    const frame=new Blob([header(),mod.HEAPU8]);
    self.postMessage({frame});
   }
  }
  mod.FS.writeFile('/tmp/query.json',bytes.encode(JSON.stringify(query)));
 }
 progress(query?.sq===2?"正在计算侍从与双向增益…":query&&!query.sq?"正在计算候选收益…":"正在计算角色…");
 vm.lua_getglobal(L,"WEB_RUN");
 exec(()=>0);
 return JSON.parse(vm.lua_tolstring(L,-1,null));
}
