-- Inside linkedRun, with the same presence transfers as the squire panel.
-- Each part gets a fresh MAIN environment. No changes to the player's saved skill selection.
  local function panelHand(hand)
    if not hand then return nil end
    local crit=hand.PreEffectiveCritChance
    local mult=hand.PreEffectiveCritMultiplier or hand.CritMultiplier
    if not crit or not mult then error("missing_viper_crit") end
    local out={crit=crit,bonus=math.max(0,mult-1)*100}
    for _,kind in ipairs({"Physical","Fire","Cold","Lightning","Chaos"}) do
      local lo,hi=hand[kind.."Min"],hand[kind.."Max"]
      if not lo or not hi then error("missing_viper_range") end
      out[kind:lower()]={lo,hi}
    end
    return out
  end
  local function panelPart(i,part)
    local actor,why=compute(i,nil,part)
    if not actor then error(why) end
    local sk=actor.mainSkill
    local eff=sk.activeEffect
    if sk~=actor.activeSkillList[i] or eff.grantedEffect.id~="VipersBitePlayer"
      or eff.statSet.index~=part or eff.statSet.skillFlags.disable or sk.disableReason
      or build.calcsTab.mainEnv.mode_effective or eff.level~=result.skills[i].level then
      error("viper_part_mismatch")
    end
    local o=actor.output
    return {main=panelHand(o.MainHand),off=panelHand(o.OffHand)}
  end
  for i,row in ipairs(result.skills) do
    if row.id=="VipersBitePlayer" and row.hit and not row.reason then
      local ok,v=pcall(function()
        return {level=row.level,strike=panelPart(i,1),serpent=panelPart(i,2)}
      end)
      if ok then links.skills[i].viper=v else links.skills[i].panelError=tostring(v) end
    end
  end
