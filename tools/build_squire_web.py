"""Extend the v26 PoB2 WASM worker with the verified local Squire overlay.
Usage: python tools/build_squire_web.py V26_CORE BRIDGE OUTPUT
"""
from pathlib import Path
import base64,hashlib,io,json,sys,zipfile
source,bridge,output=map(Path,sys.argv[1:])
sdk=bridge/'web/v1/src'
sys.path.insert(0,str(sdk))
from pack import translate
read=lambda f:f.read_text(encoding="utf-8-sig")
digest=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
overlay=bridge/'squire_028'
manifest=json.loads(read(overlay/'files.json'))
core=read(source)
def replace(s,a,b):
    assert s.count(a)==1,a[:95]
    return s.replace(a,b)
prefix=' const source='
i=core.index(prefix)+len(prefix)
worker,end=json.JSONDecoder().raw_decode(core,i)
idx=core.index('archive=',end)+len('archive=')
payload,last=json.JSONDecoder().raw_decode(core,idx)
files=io.BytesIO()
with zipfile.ZipFile(io.BytesIO(base64.b64decode(payload))) as inp, zipfile.ZipFile(files,"w") as out:
    def put(name,data):
        out.writestr(zipfile.ZipInfo(name),data,compress_type=zipfile.ZIP_DEFLATED)
    for name in inp.namelist():
        data=inp.read(name)
        if name in manifest:
            src=bridge/'engines/PoE2'/name
            assert [digest(src),digest(overlay/name)]==manifest[name],name
            assert data in (src.read_bytes(),translate(src.read_bytes())), name
            put("squire/"+name,translate((overlay/name).read_bytes()))
        if name=='browser.lua':
            host=data.decode()
            # A worker is private to a character. Each Lua state owns one immutable
            # engine flavour (stock player or isolated squire). Rebuild the BUILD
            # mode from XML; never reuse items, active spec or previous outputs.
            host=replace(host,'  dofile("Launch.lua")','  if not WEB_BOOTED then\n  dofile("Launch.lua")')
            host=replace(host,'  mainObject.main:SetMode("BUILD", false, "RouteA_Calc", xmlText)',
                '  WEB_BOOTED=true\n  end\n  mainObject.main:SetMode("BUILD", false, "RouteA_Calc", xmlText)')
            parts=[read(bridge/('pob_'+k+'.lua')) for k in ('coverage','resources','activity','squire_links','squire_actor')]
            parts[-1]=parts[-1].replace('package.loaders','package.searchers')
            # Actor probes require the full MAIN perform pass, not the UI,
            # FullDPS, other skill costs or CALCS. Stock player remains untouched.
            parts[-1]=replace(parts[-1],"    build.buildFlag=true\n    mainObject:OnFrame()", """
    local calcTab=build.calcsTab
    wipeGlobalCache()
    for _,node in pairs(build.spec.nodes) do node.finalModList=node.modList end
    local primary=calcTab.calcs.initEnv(build,"MAIN")
    calcTab.calcs.perform(primary)
    calcTab.mainEnv=primary
    calcTab.mainOutput=primary.player.output""")
            add='\n'.join(parts)+'\n'+read(Path(__file__).with_name('squire_endpoint.lua'))
            host=replace(host,'local function browser_calc()',add+'\nlocal function browser_calc()')
            host=replace(host,'  if WEB_RANK then','  if WEB_SQUIRE then return webSquire(xml) end\n  if WEB_RANK then')
            host=replace(host,'  local original, used = loadfile, {}','  local used=WEB_OVERLAYS or {}\n  if not WEB_OVERLAYS then\n  local original=loadfile')
            host=replace(host,'  local build,err = bootstrap_build(xml)','  WEB_OVERLAYS=used\n  end\n  local build,err = bootstrap_build(xml)')
            host=replace(host,'  if WEB_SQUIRE then return webSquire(xml) end','  if WEB_SQUIRE then WEB_AGAIN=browser_calc; return webSquire(xml) end')
            data=host.encode()
        if name.endswith('.zip'):out.writestr(zipfile.ZipInfo(name),data)
        else:put(name,data)
    put("squire/LICENSE.md",(overlay/'LICENSE.md').read_bytes())
worker=replace(worker,' if(query){\n  vm.lua_pushboolean',' if(query?.sq){vm.lua_pushboolean(L,1);vm.lua_setglobal(L,"WEB_SQUIRE")}else if(query){\n  vm.lua_pushboolean')
worker=replace(worker,'  if(data.query) {','''  if(data.query?.sq) {
   if(data.query.slots && out.index && out.level===data.query.level && out.weapon===out.selected){
    progress("正在独立计算侍从装备、旗帜和双向增益…");
    const extra={sq:2,slots:data.query.slots,weapon:out.weapon,index:out.index,level:out.level,
     links:{presence:"both",legacy_panel:true},root:"/squire",files:__MANIFEST__};
    try {out.actor=await runPoB(vm,factory,{},data.xml,extra,progress)}
    catch(e){out.actor={ok:false,error:String(e.message).slice(0,300)}}
   }
   self.postMessage({out});return;
  }
  if(data.query) {'''.replace('__MANIFEST__',json.dumps(dict.fromkeys(manifest,True))))
# Keep WASM files and loaded Lua modules while the character's panel is active.
worker=replace(worker,'  self.WEB_WASM=binary(data.wasm);','''  if(!self.ready){
  self.WEB_WASM=binary(data.wasm);''')
worker=replace(worker,'  const out=await runPoB(vm,factory,files,data.xml,data.query,progress);','''  self.ready={vm,factory,files};
  }
  const {vm,factory,files}=self.ready;
  const out=await runPoB(vm,factory,files,data.xml,data.query,progress);
  self.ready.files={};''')
worker=replace(worker,' const L=vm.luaL_newstate();',''' const states=self.luaStates ||= {};
 const old=query?.sq && states[query.sq];
 if(old){
   vm.lua_settop(old,0);
   vm.lua_getglobal(old,"WEB_AGAIN");
   if(vm.lua_pcallk(old,0,1,0,0,null))throw Error(vm.lua_tolstring(old,-1,null));
   return JSON.parse(vm.lua_tolstring(old,-1,null));
 }
 const L=vm.luaL_newstate();''')
worker=replace(worker,'finally{vm.lua_close(L)}','finally{if(query?.sq)states[query.sq]=L;else vm.lua_close(L)}')
core=replace(core,' host.PoB2Core=Object.freeze({',read(Path(__file__).with_name('squire_session.js'))+'\n host.PoB2Core=Object.freeze({squireSession,')
core=core[:i]+json.dumps(worker,ensure_ascii=False)+core[end:idx]+json.dumps(base64.b64encode(files.getvalue()).decode())+core[last:]
core=replace(core,'  calc:(raw,progress,signal)=>',read(Path(__file__).with_name("squire_client.js"))+'\n  calc:(raw,progress,signal)=>')
assert '</script' not in core.lower()
output.write_bytes(core.encode())
print('Built Squire worker',len(manifest),len(core))
