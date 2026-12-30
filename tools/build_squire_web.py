"""Extend the v26 PoB2 WASM worker with the verified local Squire overlay.
Usage: python tools/build_squire_web.py V26_CORE BRIDGE OUTPUT
"""
from pathlib import Path
import base64,hashlib,io,json,sys,zipfile
sys.path.insert(0,str(Path(__file__).resolve().parent))
from pob2_keystones import patch_setup, patch_perform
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
            dataOverlay=translate((overlay/name).read_bytes())
            if name=='Modules/CalcPerform.lua':
                dataOverlay=patch_perform(dataOverlay.decode()).encode()
                step='doActorAttribsConditions(env, env.minion)'
                dataOverlay=replace(dataOverlay.decode(),step,step+'\n\t\tif env.webRequirementProbe then return end').encode()
            if name=='Modules/CalcSetup.lua':
                dataOverlay=patch_setup(dataOverlay.decode()).encode()
                # MAIN still performs the full calculation; skip PoB tooltip text.
                dataOverlay=replace(dataOverlay.decode(),'env.buildBreakdown = mode == "MAIN" or mode == "CALCS"','env.buildBreakdown = mode == "CALCS"').encode()
            if name=='Modules/CalcOffence.lua':
                # Keep the original cooldown-limited speed for sustained PoB DPS.
                # Expose the action budget separately so other skills can fill waits.
                speed='output.Speed = m_min(output.Speed, 1 / output.Cooldown * output.Repeats)'
                off=replace(dataOverlay.decode(),speed,'output.BeforeCooldown = output.Speed\n\t\t\t\t\t'+speed)
                combine='combineStat("Speed", "HARMONICMEAN")'
                off=replace(off,combine,combine+"""
        if output.MainHand.BeforeCooldown and output.OffHand.BeforeCooldown then
            combineStat("BeforeCooldown", "HARMONICMEAN")
        else
            combineStat("BeforeCooldown", "OR")
        end""")
                useOff='output.Speed = output.OffHand.Speed'
                dataOverlay=replace(off,useOff,useOff+'\n\t\t\toutput.BeforeCooldown = output.OffHand.BeforeCooldown').encode()
            put("squire/"+name,dataOverlay)
        if name=='Modules/CalcSetup.lua':
            data=patch_setup(data.decode()).encode()
        if name=='Modules/CalcPerform.lua':
            data=patch_perform(data.decode()).encode()
        # Only memoize pure functions. Both caches belong to one webSquire
        # call, including its requirement, skill and presence passes.
        if name=='Data/Global.lua':
            marker='function MatchKeywordFlags(keywordFlags, modKeywordFlags)'
            data=replace(data.decode(),marker,'''local matchFlags
function MatchKeywordFlags(keywords, flags)
    if not WEB_PANEL_CACHE then return matchFlags(keywords, flags) end
    local rows=WEB_PANEL_CACHE.matches
    local row=rows[keywords]
    if not row then row={};rows[keywords]=row end
    local result=row[flags]
    if result==nil then
        result=matchFlags(keywords,flags)
        row[flags]=result
    end
    return result
end
matchFlags=function(keywordFlags, modKeywordFlags)''').encode()
        if name=='Modules/Common.lua':
            marker='function getHashFromString(string)'
            data=replace(data.decode(),marker,marker+'''
    if WEB_PANEL_CACHE then
        local hashes=WEB_PANEL_CACHE.hashes
        if not hashes[string] then hashes[string]=common.sha1(string) end
        return hashes[string]
    end''').encode()
        if name=='Classes/PassiveSpec.lua':
            # Allocation dependencies still run. Only skip routes to unallocated
            # nodes used by the PoB editor, never used by this panel.
            marker="function PassiveSpecClass:BuildNodePathsToRootNodes(roots)"
            data=replace(data.decode(),marker,marker+"\n\tif WEB_SQUIRE then return end").encode()
        if name=='Classes/CalcsTab.lua':
            # Keep weapon-set and charm validation in BuildOutput. The panel
            # reads MAIN only and has no FullDPS, tooltip or CALCS consumers.
            tab=data.decode()
            marker="function CalcsTabClass:BuildOutput(validateWeaponSets)"
            tab=replace(tab,marker,marker+"""
    local function panelMain(build, mode)
        if not WEB_SQUIRE then return self.calcs.buildOutput(build,mode) end
        local env = self.calcs.initEnv(build, mode)
        self.calcs.perform(env)
        return env
    end""")
            normal='self.mainEnv = self.calcs.buildOutput(self.build, "MAIN")'
            assert tab.count(normal)==2
            tab=tab.replace(normal,'self.mainEnv = panelMain(self.build, "MAIN")')
            marker="self.mainOutput = self.mainEnv.player.output"
            data=replace(tab,marker,marker+"\n\tif WEB_SQUIRE then return end").encode()
        if name=='Modules/Build.lua':
            marker="self.configTab.calcFunc, self.configTab.calcBase = self.calcsTab:GetMiscCalculator()"
            data=replace(data.decode(),marker,'if not WEB_SQUIRE then '+marker+' end').encode()
        if name=='browser.lua':
            host=data.decode()
            # A worker is private to a character. Each Lua state owns one immutable
            # engine flavour (stock player or isolated squire). Rebuild the BUILD
            # mode from XML; never reuse items, active spec or previous outputs.
            host=replace(host,'  dofile("Launch.lua")','  if not WEB_BOOTED then\n  dofile("Launch.lua")')
            host=replace(host,'  mainObject.main:SetMode("BUILD", false, "RouteA_Calc", xmlText)',
                '  WEB_BOOTED=true\n  end\n  mainObject.main:SetMode("BUILD", false, "RouteA_Calc", xmlText)')
            parts=[read(bridge/('pob_'+k+'.lua')) for k in ('coverage','resources','activity','squire_links','squire_actor')]
            # Export the final (presence-enabled) actor's own PoB offense.
            parts[-2]=replace(parts[-2],"      links.skills[i]={id=sk.activeEffect.grantedEffect.id,before=reference[i],average_damage=actor.output.AverageDamage,",
              read(Path(__file__).with_name("squire_offense.lua")).rstrip())
            parts[-1]=parts[-1].replace('package.loaders','package.searchers')
            # Only item removal probes stop after deriving the attributes.
            # Every displayed actor and attack uses a complete MAIN perform pass.
            parts[-1]=replace(parts[-1],"    build.buildFlag=true\n    mainObject:OnFrame()", """
    local calcTab=build.calcsTab
    wipeGlobalCache()
    for _,node in pairs(build.spec.nodes) do node.finalModList=node.modList end
    local primary=calcTab.calcs.initEnv(build,"MAIN")
    primary.webRequirementProbe=removed~=nil
    calcTab.calcs.perform(primary)
    calcTab.mainEnv=primary
    calcTab.mainOutput=primary.player.output""")
            host=replace(host,'  mainObject.main:SetMode("BUILD", false, "RouteA_Calc", xmlText)\n  for _ = 1, 6 do\n    mainObject:OnFrame()\n  end', '''  if WEB_SQUIRE then
    local app=mainObject.main
    if app.mode then app:CallMode("Shutdown") end
    app.mode="BUILD"
    app.newMode=nil
    app:CallMode("Init",false,"RouteA_Calc",xmlText)
    assert(not app.newMode and not mainObject.promptMsg,mainObject.promptMsg or "invalid build")
  else
    mainObject.main:SetMode("BUILD",false,"RouteA_Calc",xmlText)
    for _ = 1, 6 do mainObject:OnFrame() end
  end''')
            parts[-2]=replace(parts[-2],"    build.buildFlag=true\n    mainObject:OnFrame()",'''    wipeGlobalCache()
    build.outputRevision=build.outputRevision+1
    build.calcsTab:BuildOutput()''')
            parts[-1]=replace(parts[-1],'    local m,msg=compute(i)','''    local m,msg
    if i==1 then m=a else m,msg=compute(i) end''')
            add='\n'.join(parts)+'\n'+read(Path(__file__).with_name('squire_endpoint.lua'))
            host=replace(host,'local function browser_calc()',add+'\nlocal function browser_calc()')
            host=replace(host,'  if WEB_RANK then','  if WEB_SQUIRE then return webSquire(xml) end\n  if WEB_RANK then')
            host=replace(host,'  local original, used = loadfile, {}','  local used=WEB_OVERLAYS or {}\n  if not WEB_OVERLAYS then\n  local original=loadfile')
            host=replace(host,'  local build,err = bootstrap_build(xml)','  WEB_OVERLAYS=used\n  end\n  local build,err = bootstrap_build(xml)')
            host=replace(host,'  if WEB_SQUIRE then return webSquire(xml) end','''  if WEB_SQUIRE then
    WEB_AGAIN=browser_calc
    local previous=WEB_PANEL_CACHE
    WEB_PANEL_CACHE={matches={},hashes={}}
    local ok,result=pcall(webSquire,xml)
    WEB_PANEL_CACHE=previous
    if not ok then error(result,0) end
    -- Keep the standard collector. The worker can advance it while idle.
    if not WEB_SWEEP then
      function WEB_SWEEP()
        return collectgarbage("step", 512)
      end
    end
    return result
  end''')
            data=host.encode()
        if name.endswith('.zip'):out.writestr(zipfile.ZipInfo(name),data)
        else:put(name,data)
    put("squire/LICENSE.md",(overlay/'LICENSE.md').read_bytes())
worker=replace(worker,' if(query){\n  vm.lua_pushboolean',' if(query?.sq){vm.lua_pushboolean(L,1);vm.lua_setglobal(L,"WEB_SQUIRE")}else if(query){\n  vm.lua_pushboolean')
worker=replace(worker,'  if(data.query) {','''  if(data.query?.sq) {
   if(data.query.slots && out.index && out.level===data.query.level && out.weapon===out.selected){
    progress("正在独立计算侍从装备、旗帜和双向增益…");
    const extra={sq:2,slots:data.query.slots,xml_set:data.query.xml_set,weapon:out.weapon,index:out.index,level:out.level,
     links:{presence:"both",legacy_panel:true},root:"/squire",files:__MANIFEST__};
    try {out.actor=await runPoB(vm,factory,{},data.xml,extra,progress)}
    catch(e){out.actor={ok:false,error:String(e.message).slice(0,300)}}
   }
   self.postMessage({out});return;
  }
  if(data.query) {'''.replace('__MANIFEST__',json.dumps(dict.fromkeys(manifest,True))))
# Keep WASM files and loaded Lua modules while the character's panel is active.
worker=replace(worker,'  self.WEB_WASM=binary(data.wasm);','''  clearTimeout(self.sweep);
  if(!self.ready){
  self.WEB_WASM=binary(data.wasm);''')
worker=replace(worker,'  const out=await runPoB(vm,factory,files,data.xml,data.query,progress);','''  self.ready={vm,factory,files};
  }
  const {vm,factory,files}=self.ready;
  const out=await runPoB(vm,factory,files,data.xml,data.query,progress);
  self.ready.files={};
  if(data.query?.sq===2){self.postMessage({out});return;}''')
worker=replace(worker,' const L=vm.luaL_newstate();',''' const states=self.luaStates ||= {};
 const old=query?.sq && states[query.sq];
 if(old){
   vm.lua_settop(old,0);
   vm.lua_getglobal(old,"WEB_AGAIN");
   if(vm.lua_pcallk(old,0,1,0,0,null))throw Error(vm.lua_tolstring(old,-1,null));
   const value=JSON.parse(vm.lua_tolstring(old,-1,null));
   // Give Lua a small amount of collection work after returning the
   // actor result. A queued request cancels the timer on message entry.
   if (query.sq===2) {
    self.sweep=setTimeout(()=>{
     const end=performance.now()+45;
     do {
      vm.lua_settop(old,0);
      vm.lua_getglobal(old,"WEB_SWEEP");
      if(vm.lua_pcallk(old,0,1,0,0,null)||vm.lua_toboolean(old,-1))break;
     }while(performance.now()<end);
     vm.lua_settop(old,0);
    },0);
   }
   return value;
 }
 const L=vm.luaL_newstate();''')
worker=replace(worker,'finally{vm.lua_close(L)}','finally{if(query?.sq)states[query.sq]=L;else vm.lua_close(L)}')
core=replace(core,' host.PoB2Core=Object.freeze({',read(Path(__file__).with_name('squire_session.js')).replace('__MANIFEST__',json.dumps(dict.fromkeys(manifest,True)))+'\n host.PoB2Core=Object.freeze({squireSession,')
core=core[:i]+json.dumps(worker,ensure_ascii=False)+core[end:idx]+json.dumps(base64.b64encode(files.getvalue()).decode())+core[last:]
core=replace(core,'  calc:(raw,progress,signal)=>',read(Path(__file__).with_name("squire_client.js"))+'\n  calc:(raw,progress,signal)=>')
from build_rank_web import join_ranking
core=join_ranking(core, bridge)
assert '</script' not in core.lower()
output.write_bytes(core.encode())
print('Built Squire worker',len(manifest),len(core))
