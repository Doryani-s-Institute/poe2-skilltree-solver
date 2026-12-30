      local o=actor.output
      local function num(v)
        if type(v)=="number" and v==v and math.abs(v)<math.huge then return v end
      end
      -- CombinedDPS can be a per-use number when PoB sets showAverage.
      -- TotalDPS already handles accuracy, both weapons and hit multipliers.
      local single=sk.skillData and sk.skillData.showAverage
      local hands={}
      for _,key in ipairs({"MainHand","OffHand"}) do
        local h=o[key]
        if h then hands[key]={average=num(h.AverageDamage),speed=num(h.Speed),chance=num(h.HitChance)} end
      end
      links.skills[i]={id=sk.activeEffect.grantedEffect.id,before=reference[i],average_damage=num(o.AverageDamage),
        name=sk.activeEffect.grantedEffect.name,average_hit=num(o.AverageHit),rate=num(o.Speed),action_rate=num(o.BeforeCooldown),
        hit_rate=num(o.HitSpeed),cooldown=num(o.Cooldown),hit_dps=num(o.TotalDPS),hands=hands,
        dot_dps=num(o.TotalDotDPS),crit=num(o.CritChance),per_use=single or false,
        combined=not single and num(o.CombinedDPS) or nil,
        attack=sk.skillTypes[SkillType.Attack] or false,spell=sk.skillTypes[SkillType.Spell] or false,
