"""PoB2 0.28.0 compatibility patch for both stock and squire calculations.

Apply to trusted engine sources only. Never allocate a synthetic tree node:
an item grant must not create a path, affect jewel radii or cost points.
"""


def _weapon_keystones(source: str) -> str:
    """Project item grants into the temporary weapon eligibility pass only."""
    def section(first, after):
        if source.count(first) != 1 or source.count(after) != 1:
            raise ValueError("Unexpected PoB2 weapon setup: " + first)
        start = source.index(first)
        return source[start:source.index(after, start)]

    # Include sockets opened by equipment. Keep the original mutation and
    # warning code single-pass, and share PoB's slot and disabler predicates.
    grants = section("local grantedNodes = env.spec:CollectGrantedPassiveNodesFromItems(",
                     "-- save augment counts so we can track going over count limits")
    selection = section("local weaponSetCount = m_max(build.itemsTab:GetWeaponSetCount(",
                        "-- Ignore a bow's incompatible wand")
    disablers = section("if not env.configInput.ignoreItemDisablers then", "env.itemSlotIndex = { }")
    anchor = "local weaponFlagState = {"
    if source.count(anchor) != 1:
        raise ValueError("Unexpected PoB2 weapon flag setup")
    preview = '''if not accelerate.requirementsItems then
        ''' + grants + '''
    end
    local function selectedWeapon(name)
        if override.repSlotName == name then return override.repItem end
        local slot = build.itemsTab.slots[name]
        return slot and build.itemsTab.items[slot.selItemId]
    end
    local function giantWeapon(item)
        return item and (item.type == "Two Hand Sword" or item.type == "Two Hand Axe" or item.type == "Two Hand Mace")
    end
    local function previewWeaponKeystones()
        -- Only scan equipment for permissions relevant to the active set.
        local wanted = {}
        for _, name in ipairs(defaultAttackSlots[env.weaponSet]) do
            local weapon = selectedWeapon(name)
            if weapon and weapon.type == "Wand" then wanted["Arcane Archery"] = "ArcaneArchery" end
            if weapon and weapon.type == "Talisman" then wanted["Lord of the Wilds"] = "LordOfTheWilds" end
            if giantWeapon(weapon) then wanted["Giant's Blood"] = "GiantsBlood" end
        end
        for name, flag in pairs(wanted) do
            if nodesModsList:Flag(nil, flag) or modDB:Flag(nil, flag) then wanted[name] = nil end
        end
        if not next(wanted) then return end
        -- Resolve candidates without changing jewel state, skill lists,
        -- warnings or weapon slots. A rejected jewel cannot grant a keystone.
        local items, limits, candidates = {}, {}, {}
        ''' + selection + '''
            if not item or (slot.weaponSet and slot.weaponSet ~= env.weaponSet) then
                goto continue
            end
            if slot.nodeId then
                if not env.allocNodes[slot.nodeId] or not build.itemsTab:IsItemValidForSlot(item, slotName) then
                    goto continue
                end
                if item.limit and not env.configInput.ignoreJewelLimits then
                    local key = item.base.subType == "Timeless" and "Historic" or item.title
                    limits[key] = (limits[key] or 0) + 1
                    if limits[key] > item.limit then goto continue end
                end
            end
            if slot.weaponSet then slotName = baseWeaponSlotName(slotName) end
            items[slotName] = item
            if item.type ~= "Flask" and item.type ~= "Charm" then
                for _, mod in ipairs(item:GetActiveModListForSlotNum(slot.slotNum, canUseBonded)) do
                    if mod.name == "Keystone" and wanted[mod.value] then
                        candidates[slotName] = slot
                        break
                    end
                end
            end
            ::continue::
        end
        if not next(candidates) then return end
        ''' + disablers + '''
        for name, slot in pairs(candidates) do
            local item = items[name]
            local parent = slot.parentSlot and items[slot.parentSlot.slotName]
            if item and (not slot.parentSlot or (parent and (parent.jewelSocketCount or 0) >= slot.slotNum)) then
                local mods = new("ModList"):ModList()
                mods:AddList(item:GetActiveModListForSlotNum(slot.slotNum, canUseBonded))
                for _, key in ipairs(mods:List(nil, "Keystone")) do
                    local keystone = wanted[key] and env.spec.tree.keystoneMap[key]
                    if keystone then
                        nodesModsList:AddList(keystone.modList)
                        wanted[key] = nil
                    end
                end
            end
        end
    end
    -- nodesModsList is private to CalcSetup. CalcPerform still merges the
    -- real Keystone LIST exactly once, including when both sources exist.
    previewWeaponKeystones()
    '''
    # Saved sets can contain a leftover off-hand. Filter it before its
    # granted skills and modifiers enter the calculation, without editing XML.
    before = "-- Ignore a bow's incompatible wand"
    guard = """if item and slotName == defaultAttackSlots[env.weaponSet][2] then
                local main = selectedWeapon(defaultAttackSlots[env.weaponSet][1])
                -- Mirror PoB's replacement rule for stale sets and passive edits.
                if main and main.type == "Talisman" and (not weaponFlagState.lordOfTheWilds
                    or item.type ~= "Sceptre" or item.rarity == "UNIQUE" or item.rarity == "RELIC") then
                    goto continue
                end
                if (giantWeapon(main) or giantWeapon(item)) and not weaponFlagState.giantsBlood then
                    goto continue
                end
            end
            """
    source = source.replace(before, guard + before)
    return source.replace(grants, "").replace(anchor, preview + anchor)


def patch_setup(source: str) -> str:
    """Patch early item decisions before the general keystone merge."""
    def once(old, new):
        nonlocal source
        if source.count(old) != 1:
            raise ValueError("Unexpected PoB2 CalcSetup: " + old[:64])
        source = source.replace(old, new)

    source = source.replace("\r\n", "\n")
    once("wipeTable(env.talismanModList)", "env.talismanModList = nil")
    once("local charmEmpowerments = {}", """local pendingAmulet, amuletScale
        local charmEmpowerments = {}""")
    # Keep the original scale, bonded selection, and Spirit exclusion. Slot
    # validation, requirements and counts still execute in the normal order.
    begin = 'if item.type == "Amulet" and env.allocNodes[39935]'
    end = 'elseif (slotName == "Weapon 1" or slotName == "Weapon 2") and modDB.conditions["AffectedByEnergyBlade"] then'
    if source.count(begin) != 1 or source.count(end) != 1:
        raise ValueError("Unexpected PoB2 amulet routing")
    start = source.index(begin)
    stop = source.index(end, start)
    once(source[start:stop], '''if item.type == "Amulet" then
                    pendingAmulet, amuletScale = srcList, scale
                ''')
    once("env.charmEmpowerments = charmEmpowerments", '''if pendingAmulet then
            local node = env.allocNodes[39935]
            local transfer = node and node.dn == "Necromantic Talisman"
            -- Only mods actually accepted into the player's equipment DB
            -- qualify. Inactive sets and invalid or excess jewels never enter it.
            if not transfer then
                for _, name in ipairs(env.itemModDB:List(nil, "Keystone")) do
                    if name == "Necromantic Talisman" then
                        transfer = true
                        break
                    end
                end
            end
            if transfer then
                env.talismanModList = new("ModList"):ModList()
                env.talismanModList:ScaleAddList(pendingAmulet, amuletScale)
            else
                env.itemModDB:ScaleAddList(pendingAmulet, amuletScale)
            end
        end
        env.charmEmpowerments = charmEmpowerments''')
    # PoB applies the extra percentage separately after merging the tree.
    # Send that portion to the same actor, without duplicating flags/grants.
    once("modDB:ScaleAddMod(modCopy, amuletEffectMod)", '''if env.talismanModList then
                if amuletEffectMod ~= 0 and type(mod.value) == "number" then
                    env.talismanModList:ScaleAddMod(modCopy, amuletEffectMod)
                end
            else
                modDB:ScaleAddMod(modCopy, amuletEffectMod)
            end''')
    # ModParser creates a Have... flag alongside a Keystone LIST for items.
    # PassiveTree only creates the LIST. Match ModParser's spelling (including
    # "of", "the" and apostrophes) after the active tree and gear have merged.
    # Never infer presence from an item string, radius text or inactive set.
    tree_merge = "env.modDB:AddList(calcs.buildModListForNodeList(env, env.allocNodes, true))"
    once(tree_merge, tree_merge + """
    for _, entry in ipairs(env.modDB:Tabulate("LIST", nil, "Keystone")) do
        local name, source = entry.value, entry.mod.source
        if source and source:match("^Tree%d+$") and isValueInArray(env.data.keystones, name) then
            local flag = "Condition:Have" .. name:gsub(" %l", string.upper):gsub(" ", "")
            if not env.modDB:Flag(nil, flag) then
                env.modDB:NewMod(flag, "FLAG", true, source)
            end
        end
    end""")
    return _weapon_keystones(source)


def patch_perform(source: str) -> str:
    """Project missing reservation mods into the transient cross-set skill only."""
    anchor = 'activeSkill.skillModList = new("ModList"):ModList(activeSkill.baseSkillModList)'
    if source.count(anchor) != 1:
        raise ValueError("Unexpected PoB2 CalcPerform skill initialization")
    # A paired context is initialized but has not run perform(). Do not mutate
    # its database: Full DPS may subsequently perform that context itself.
    return source.replace(anchor, anchor + """
        if activeSkill.actor ~= env.player and activeSkill.skillData.reservesInAllWeaponSets then
            local group = activeSkill.socketGroup
            local owner = group and env.weaponSetEnvs and env.weaponSetEnvs[group.usingSkillSet]
            local key = "Trusted Kinship"
            if owner and owner.player == activeSkill.actor
                and not (owner.keystonesAdded and owner.keystonesAdded[key])
                and isValueInArray(owner.modDB:List(nil, "Keystone"), key) then
                -- Use the engine's companion/non-companion tags and values.
                -- List membership stays boolean even for two grant sources.
                activeSkill.skillModList:AddList(owner.spec.tree.keystoneMap[key].modList)
            end
        end""")


def native_loader(engine, overlay=None):
    """Load both patched modules in one private VM before Launch.lua."""
    from pathlib import Path
    import json

    body = "do\n"
    cases = []
    for module, patch in (("CalcSetup", patch_setup), ("CalcPerform", patch_perform)):
        path = Path(overlay or engine) / "Modules" / (module + ".lua")
        source = patch(path.read_text(encoding="utf-8-sig"))
        body += f"local function load{module}(...)\n{source}\nend\n"
        if overlay:
            # Keep the squire's manifest and its absolute loadfile paths.
            name = json.dumps(path.as_posix(), ensure_ascii=False)
            cases.append(f"    if file == {name} then return load{module} end\n")
        else:
            body += f'package.preload["Modules.{module}"] = load{module}\n'
    if overlay:
        body += "local original = loadfile\nfunction loadfile(file, ...)\n"
        body += "".join(cases) + "    return original(file, ...)\nend\n"
    return (body + "end\n").encode("utf8")
