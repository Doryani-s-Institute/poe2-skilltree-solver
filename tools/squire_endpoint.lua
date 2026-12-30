local function webSquire(xml)
  local data=assert(io.open("/tmp/query.json","rb")):read("*a")
  local q=require("dkjson").decode(data)
  if q.sq==2 then return POB2_SQUIRE(xml,data) end
  local build,err=bootstrap_build(xml)
  assert(build,err)
  assert(build.spec.treeVersion=="1_0","需要 1_0 天赋树")
  local env=build.calcsTab.mainEnv
  local groups=pob2_activity(build)
  local active,idx=0,nil
  local out=env.player.output
  for i,g in ipairs(groups) do
    local sg=build.skillsTab.socketGroupList[i]
    g.here=(not g.assigned or g.assigned==env.weaponSet) and sg["set"..env.weaponSet]~=false
    g.ids={}
    for j,gem in ipairs(sg.gemList) do
      if gem.enabled~=false then table.insert(g.ids,gem.skillId or gem.nameSpec) end
    end
    if g.id=="SquireCompanionPlayer" and g.here and g.enabled and g.gem_enabled then
      for _,effect in ipairs(g.effects) do
        if effect.id==g.id and effect.same_actor and not effect.disabled then
          active=active+1
          idx=i
        end
      end
    end
  end
  return to_json({ok=true,version=launch.versionNumber,weapon=env.weaponSet,main=env.mainSocketGroup,
    level=build.characterLevel,selected=build.itemsTab.activeItemSet.weaponSet,groups=groups,
    spirit=pob2_resources(build).spirit,index=active==1 and idx or nil,
    player={life=out.Life,es=out.EnergyShield,move=out.MovementSpeedMod}})
end
